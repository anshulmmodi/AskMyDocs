# document_chatbot/core.py
from fastapi import HTTPException
from langchain.text_splitter import RecursiveCharacterTextSplitter
from langchain_community.vectorstores import FAISS
from langchain_huggingface import HuggingFaceEmbeddings
from langchain.docstore.document import Document
from PyPDF2 import PdfReader
import os
import pickle
import logging
from typing import List, Optional
from collections import deque
import docx2txt
import faiss
import numpy as np
import requests
from database import get_chatbot_files_by_ids
from llm_manager import llm_manager

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# Initialize Sentence Transformer for embeddings
embedding_model = HuggingFaceEmbeddings(model_name="all-MiniLM-L6-v2")

# Initialize text splitter for chunking
text_splitter = RecursiveCharacterTextSplitter(
    chunk_size=1000,
    chunk_overlap=200,
    length_function=len
)

# Global variables
vector_store = None
chat_history = deque(maxlen=3)
active_indexes = {}
active_chunks = {}
chat_histories = {}

# Directory to store uploaded files and FAISS indexes
UPLOAD_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "document_uploads"))
os.makedirs(UPLOAD_DIR, exist_ok=True)

# Default prompt
DEFAULT_PROMPT = """
You are a helpful assistant. Use the following context and chat history to answer the user's question. If the context doesn't contain enough information, say so and provide a general answer if possible.

Chat History:
{history_text}

Context:
{context}

Question: {query}

Answer:
"""


# Helper functions
def extract_text(file_path: str, file_extension: str) -> str:
    try:
        if file_extension == ".pdf":
            with open(file_path, "rb") as f:
                pdf_reader = PdfReader(f)
                text = ""
                for page in pdf_reader.pages:
                    extracted_text = page.extract_text()
                    if extracted_text:
                        text += extracted_text
                return text
        elif file_extension == ".docx":
            text = docx2txt.process(file_path)
            return text
        else:
            raise ValueError(f"Unsupported file extension: {file_extension}")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error extracting text: {str(e)}")

def chunk_text_hybrid(text: str, chunk_size: int, overlap: int) -> List[str]:
    splitter = RecursiveCharacterTextSplitter(chunk_size=chunk_size, chunk_overlap=overlap, length_function=len)
    return splitter.split_text(text)

def generate_embeddings(chunks: List[str]) -> np.ndarray:
    embeddings = embedding_model.embed_documents(chunks)
    return np.array(embeddings)

def create_and_save_faiss_index(embeddings: np.ndarray, faiss_path: str) -> faiss.IndexFlatL2:
    dimension = embeddings.shape[1]
    index = faiss.IndexFlatL2(dimension)
    index.add(embeddings)
    faiss.write_index(index, faiss_path)
    return index

def load_faiss_index(faiss_path: str) -> faiss.IndexFlatL2:
    if not os.path.exists(faiss_path):
        raise HTTPException(status_code=404, detail=f"FAISS index not found at {faiss_path}")
    return faiss.read_index(faiss_path)

def load_chunks(chunk_path: str) -> List[str]:
    if not os.path.exists(chunk_path):
        raise HTTPException(status_code=404, detail=f"Chunk file not found at {chunk_path}")
    with open(chunk_path, "rb") as f:
        return pickle.load(f)
    
def estimate_tokens(text: str) -> int:
    words = len(text.split())
    return int(words * 1.3)

def split_into_segments(text: str, max_tokens: int = 2000) -> List[str]:
    segments = []
    current_segment = ""
    current_tokens = 0
    for line in text.split("\n"):
        line_tokens = estimate_tokens(line)
        if current_tokens + line_tokens > max_tokens:
            if current_segment:
                segments.append(current_segment.strip())
            current_segment = line
            current_tokens = line_tokens
        else:
            current_segment += "\n" + line
            current_tokens += line_tokens
    if current_segment:
        segments.append(current_segment.strip())
    return segments

def generate_summary_segment(segment: str) -> str:
    prompt = f"""
You are a helpful assistant. Summarize the following document segment in 100-150 words, capturing key points and themes. Focus on concise and accurate representation of the content.

Document Segment:
{segment}

Summary:
"""
    response = llm_manager.query(prompt)
    return response.strip()

def merge_summaries(partial_summaries: List[str]) -> str:
    combined_text = "\n\n".join(partial_summaries)
    prompt = f"""
You are a helpful assistant. Combine the following partial summaries into a single, cohesive summary of 200-300 words. Ensure the final summary is concise, avoids redundancy, and captures the key points and themes of the original documents.

Partial Summaries:
{combined_text}

Final Summary:
"""
    response = llm_manager.query(prompt)
    return response.strip()

def validate_prompt(prompt: str) -> bool:
    required_placeholders = ["{history_text}", "{context}", "{query}"]
    return all(placeholder in prompt for placeholder in required_placeholders)

def load_documents_from_db(file_ids: List[int]) -> List[Document]:
    documents = []
    files = get_chatbot_files_by_ids(file_ids)
    for file in files:
        file_path = file["pdf_document_path"]
        file_name = file["file_name"]
        file_extension = os.path.splitext(file_name)[1].lower()
        if not os.path.exists(file_path):
            raise HTTPException(status_code=404, detail=f"File not found: {file_name}")
        text = extract_text(file_path, file_extension)
        if text:
            documents.append(Document(page_content=text, metadata={"source": file_name}))
    return documents

# Query functions
def query_chatbot(query: str, deep_search: bool = False, file_ids: Optional[List[int]] = None) -> str:
    global vector_store
    
    if not query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty.")
    
    if file_ids:
        documents = load_documents_from_db(file_ids)
        if not documents:
            raise HTTPException(status_code=400, detail="No valid documents found for provided file IDs.")
        
        chunks = text_splitter.split_documents(documents)
        temp_vector_store = FAISS.from_documents(chunks, embedding_model)
        retriever = temp_vector_store.as_retriever(search_kwargs={"k": 6 if deep_search else 3})
    else:
        if vector_store is None:
            raise HTTPException(status_code=400, detail="No documents have been uploaded yet.")
        retriever = vector_store.as_retriever(search_kwargs={"k": 6 if deep_search else 3})
    
    relevant_docs = retriever.get_relevant_documents(query)
    
    context = "\n\n".join([doc.page_content for doc in relevant_docs])
    if not context:
        return "No relevant information found in the documents."

    history_text = ""
    for chat in chat_history:
        history_text += f"User: {chat['query']}\nAssistant: {chat['answer']}\n\n"

    prompt = DEFAULT_PROMPT.format(
        history_text=history_text,
        context=context,
        query=query
    )
    
    response = llm_manager.query(prompt)
    chat_history.append({"query": query, "answer": response})
    
    return response

def query_chatbot_v2(query: str, deep_search: bool, file_ids: Optional[List[int]], k: int, prompt_template: str) -> str:
    global vector_store
    
    if not query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty.")
    
    if file_ids:
        documents = load_documents_from_db(file_ids)
        if not documents:
            raise HTTPException(status_code=400, detail="No valid documents found for provided file IDs.")
        
        chunks = text_splitter.split_documents(documents)
        temp_vector_store = FAISS.from_documents(chunks, embedding_model)
        retriever = temp_vector_store.as_retriever(search_kwargs={"k": k})
    else:
        if vector_store is None:
            raise HTTPException(status_code=400, detail="No documents have been uploaded yet.")
        retriever = vector_store.as_retriever(search_kwargs={"k": k})
    
    relevant_docs = retriever.get_relevant_documents(query)
    
    context = "\n\n".join([doc.page_content for doc in relevant_docs])
    if not context:
        return "No relevant information found in the documents."

    history_text = ""
    for chat in chat_history:
        history_text += f"User: {chat['query']}\nAssistant: {chat['answer']}\n\n"

    try:
        prompt = prompt_template.format(
            history_text=history_text,
            context=context,
            query=query
        )
    except KeyError as e:
        logger.error(f"Prompt formatting error: Missing placeholder {str(e)} in prompt: {prompt_template}")
        raise HTTPException(
            status_code=500,
            detail=f"Invalid prompt template: Missing placeholder {str(e)}. Ensure prompt includes {{history_text}}, {{context}}, and {{query}}."
        )
        
    response = llm_manager.query(prompt)
    chat_history.append({"query": query, "answer": response})
    
    return response