# document_chatbot/main.py
from fastapi import FastAPI, UploadFile, File, HTTPException, Form, APIRouter, Body
from fastapi.responses import JSONResponse
from pydantic import BaseModel
import os
from langchain_community.vectorstores import FAISS
from langchain.docstore.document import Document
import pickle
from fastapi.middleware.cors import CORSMiddleware
from typing import List, Optional
from llm_manager import llm_manager


from core import (
    extract_text,
    chunk_text_hybrid,
    generate_embeddings,
    create_and_save_faiss_index,
    load_faiss_index,
    load_chunks,
    estimate_tokens,
    split_into_segments,
    generate_summary_segment,
    merge_summaries,
    validate_prompt,
    load_documents_from_db,
    query_chatbot,
    query_chatbot_v2,
    vector_store,
    chat_history,
    active_indexes,
    active_chunks,
    chat_histories,
    UPLOAD_DIR,
    embedding_model,
    text_splitter,
    DEFAULT_PROMPT,
    logger,
)
from database import (
    insert_chatbot_file,
    get_chatbot_files_by_ids,
    get_all_chatbot_files,
    get_chatbot_file_by_id,
    get_chatbot_file_by_name_and_method,
    delete_chatbot_file,
    update_chatbot_file,
    add_folder,
    get_folders,
    build_folder_tree,
    get_files_in_folder,
    delete_folder,
    update_folder_name,
    insert_file_config,
    update_file_config,
    get_file_config,
    get_file_configs_by_ids,
    delete_file_config,
    get_all_file_configs,
    update_pdf_folder
)

# Initialize FastAPI app and routers
app = FastAPI(title="RAG Chatbot API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
v1_router = APIRouter(prefix="/v1")
v2_router = APIRouter(prefix="/v2")

# Pydantic models
class ModelTypeRequest(BaseModel):
    model_type: str

class AskInputV1(BaseModel):
    query: str
    deep_search: bool = False
    file_ids: Optional[List[int]] = None

class AskInputV2(BaseModel):
    query: str
    deep_search: bool = False
    file_ids: Optional[List[int]] = None
    k: Optional[int] = None

class PdfIdsRequest(BaseModel):
    pdf_ids: List[int]

class UpdatePdfRequest(BaseModel):
    show_in_menu: Optional[bool] = None
    folder_id: Optional[int] = None

class UpdateFolderRequest(BaseModel):
    name: str

class FolderRequest(BaseModel):
    name: str
    parent_id: Optional[int] = None

class GenerateMoMRequest(BaseModel):
    pass

class GenerateContentInput(BaseModel):
    file_ids: List[int]
    task_type: str

class FileConfigInput(BaseModel):
    file_id: int
    k: Optional[int] = None
    prompt: Optional[str] = None

@v1_router.post("/set-model/")
def set_model(model: str = Body(..., embed=True)):
    try:
        from llm_manager import llm_manager
        llm_manager.default_model = model  # update default
        return {
            "status": "success",
            "message": f"Model set to {model}",
            "data": {"current_model": llm_manager.default_model}
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Version 1 endpoints
@v1_router.post("/upload/")
async def upload_file(
    file: UploadFile = File(...),
    chunking_method: str = Form("hybrid"),
    show_in_menu: bool = Form(False),
    folder_id: str = Form(None),
    chunk_size: int = Form(500),
    chunk_overlap: int = Form(100)
):
    folder_id_int = None
    try:
        logger.info(f"Uploading file: {file.filename}, chunk_size={chunk_size}, chunk_overlap={chunk_overlap}")
        file_extension = os.path.splitext(file.filename)[1].lower()
        if file_extension not in ['.pdf', '.docx']:
            raise HTTPException(status_code=400, detail="Only PDF and DOCX files are allowed")

        file_path = os.path.join(UPLOAD_DIR, file.filename)
        base_name = os.path.splitext(file.filename)[0]
        faiss_path = os.path.join(UPLOAD_DIR, f"{base_name}.faiss")
        chunk_path = os.path.join(UPLOAD_DIR, f"{base_name}_chunks.pkl")

        existing_file = get_chatbot_file_by_name_and_method(file.filename, chunking_method)
        if existing_file:
            logger.info(f"File {file.filename} already exists in database with ID {existing_file['id']}")
            index = load_faiss_index(faiss_path)
            chunks = load_chunks(chunk_path)
            file_id = existing_file['id']
        else:
            logger.info(f"Saving file to {file_path}")
            with open(file_path, "wb") as f:
                content = await file.read()
                f.write(content)
            text = extract_text(file_path, file_extension)
            chunks = chunk_text_hybrid(text, chunk_size=chunk_size, overlap=chunk_overlap)
            with open(chunk_path, "wb") as f:
                pickle.dump(chunks, f)
            embeddings = generate_embeddings(chunks)
            index = create_and_save_faiss_index(embeddings, faiss_path)
            folder_id_int = int(folder_id) if folder_id and folder_id.isdigit() else None
            file_id = insert_chatbot_file(
                file_name=file.filename,
                pdf_document_path=file_path,
                chunking_document_path=chunk_path,
                faiss_doc_path=faiss_path,
                chunking_method=chunking_method,
                number_of_chunks=len(chunks),
                show_in_menu=show_in_menu,
                folder_id=folder_id_int
            )
            insert_file_config(file_id=file_id, k=3, prompt=None)

        active_indexes[base_name] = index
        active_chunks[base_name] = chunks
        chat_histories[base_name] = []

        global vector_store
        documents = [Document(page_content=chunk, metadata={"source": file.filename}) for chunk in chunks]
        if vector_store is None:
            vector_store = FAISS.from_documents(documents, embedding_model)
        else:
            vector_store.add_documents(documents)

        return {
            "message": f"{file_extension.upper()[1:]} uploaded and processed successfully",
            "filename": file.filename,
            "chunking_method": chunking_method,
            "num_chunks": len(chunks),
            "show_in_menu": show_in_menu,
            "folder_id": folder_id_int,
            "file_id": file_id,
            "chunk_size": chunk_size,
            "chunk_overlap": chunk_overlap
        }
    except Exception as e:
        logger.error(f"Upload error: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

@v1_router.post("/select-pdfs/")
async def select_pdfs(request: PdfIdsRequest):
    try:
        pdf_ids = request.pdf_ids
        pdf_files = get_chatbot_files_by_ids(pdf_ids)
        if not pdf_files:
            raise HTTPException(status_code=404, detail="No files found with the given IDs")
        for pdf_file in pdf_files:
            base_name = os.path.splitext(pdf_file['file_name'])[0]
            faiss_path = pdf_file['faiss_doc_path']
            chunk_path = pdf_file['chunking_document_path']
            index = load_faiss_index(faiss_path)
            chunks = load_chunks(chunk_path)
            active_indexes[base_name] = index
            active_chunks[base_name] = chunks
            chat_histories[base_name] = []
        return {"message": "Files selected successfully"}
    except Exception as e:
        logger.error(f"Error in file selection process: {str(e)}")
        raise HTTPException(status_code=422, detail=f"Failed to process files: {str(e)}")

@v1_router.delete("/delete-pdf/{pdf_id}")
async def delete_pdf(pdf_id: int):
    try:
        pdf_file = get_chatbot_file_by_id(pdf_id)
        if not pdf_file:
            raise HTTPException(status_code=404, detail=f"File with ID {pdf_id} not found")
        pdf_path = pdf_file['pdf_document_path']
        chunk_path = pdf_file['chunking_document_path']
        faiss_path = pdf_file['faiss_doc_path']
        for file_path in [pdf_path, chunk_path, faiss_path]:
            if os.path.exists(file_path):
                os.remove(file_path)
        base_name = os.path.splitext(pdf_file['file_name'])[0]
        active_indexes.pop(base_name, None)
        active_chunks.pop(base_name, None)
        chat_histories.pop(base_name, None)
        delete_file_config(pdf_id)
        success = delete_chatbot_file(pdf_id)
        if not success:
            raise HTTPException(status_code=404, detail=f"File with ID {pdf_id} not found in database")
        return {"message": f"File with ID {pdf_id} deleted successfully"}
    except Exception as e:
        logger.error(f"Error deleting file: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Error deleting file: {str(e)}")

@v1_router.put("/update-pdf/{pdf_id}")
async def update_pdf(pdf_id: int, request: UpdatePdfRequest):
    try:
        pdf_file = get_chatbot_file_by_id(pdf_id)
        if not pdf_file:
            raise HTTPException(status_code=404, detail=f"File with ID {pdf_id} not found")
        if request.show_in_menu is not None:
            success = update_chatbot_file(pdf_id, request.show_in_menu)
            if not success:
                raise HTTPException(status_code=404, detail=f"Failed to update menu status for file ID {pdf_id}")
        if request.folder_id is not None:
            success = update_pdf_folder(pdf_id, request.folder_id)
            if not success:
                raise HTTPException(status_code=404, detail=f"Failed to update folder for file ID {pdf_id}")
        return {"message": f"File with ID {pdf_id} updated successfully"}
    except Exception as e:
        logger.error(f"Error updating file: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Error updating file: {str(e)}")

@v1_router.post("/table-contents/")
async def get_table_contents():
    try:
        chatbot_files = get_all_chatbot_files()
        for file in chatbot_files:
            file['show_in_menu'] = bool(file['show_in_menu'])
        return chatbot_files
    except Exception as e:
        logger.error(f"Error retrieving table contents: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@v1_router.post("/folders/")
async def create_folder(request: FolderRequest):
    try:
        folder_id = add_folder(request.name, request.parent_id)
        return {
            "message": f"Folder '{request.name}' created successfully",
            "folder_id": folder_id,
            "name": request.name,
            "parent_id": request.parent_id
        }
    except Exception as e:
        logger.error(f"Error creating folder: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@v1_router.post("/get-folders/")
async def list_folders():
    try:
        folders = get_folders()
        return {"folders": [{"id": fid, "name": fname, "level": level} for fid, fname, level in folders]}
    except Exception as e:
        logger.error(f"Error listing folders: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@v1_router.post("/folder-tree/")
async def get_folder_tree():
    try:
        folder_tree = build_folder_tree()
        return {"folder_tree": folder_tree}
    except Exception as e:
        logger.error(f"Error fetching folder tree: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@v1_router.post("/folders/{folder_id}/files/")
async def list_files_in_folder(folder_id: int):
    try:
        files = get_files_in_folder(folder_id)
        for file in files:
            file['show_in_menu'] = bool(file['show_in_menu'])
        return {"files": files}
    except Exception as e:
        logger.error(f"Error listing files in folder: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@v1_router.post("/default-prompt/")
async def get_default_prompt():
    return DEFAULT_PROMPT

@v1_router.post("/ask/")
async def ask_endpoint(input: AskInputV1):
    try:
        response = query_chatbot(input.query, input.deep_search, input.file_ids)
        return JSONResponse(
            status_code=200,
            content={
                "query": input.query,
                "answer": response,
                "deep_search": input.deep_search,
                "file_ids": input.file_ids
            }
        )
    except HTTPException as e:
        raise e
    except Exception as e:
        logger.error(f"Error processing v1/ask query: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error processing query: {str(e)}")

@v1_router.post("/generate-content/")
async def generate_content(input: GenerateContentInput):
    try:
        if input.task_type != "summary":
            raise HTTPException(status_code=400, detail="Only 'summary' task_type is supported")

        files = get_chatbot_files_by_ids(input.file_ids)
        if not files:
            raise HTTPException(status_code=404, detail="No files found with the given IDs")

        combined_text = ""
        for file in files:
            file_name = file["file_name"]
            chunk_path = file["chunking_document_path"]
            file_extension = os.path.splitext(file_name)[1].lower()
            if file_extension not in [".pdf", ".docx"]:
                raise HTTPException(status_code=400, detail=f"Unsupported file type: {file_name}")

            chunks = load_chunks(chunk_path)
            file_text = "\n".join(chunks)
            combined_text += f"\n\n--- Document: {file_name} ---\n{file_text}"

        total_tokens = estimate_tokens(combined_text)
        max_tokens = 2000

        if total_tokens <= max_tokens:
            content = generate_summary_segment(combined_text)
        else:
            segments = split_into_segments(combined_text, max_tokens)
            partial_summaries = [generate_summary_segment(segment) for segment in segments]
            content = merge_summaries(partial_summaries)

        return {
            "file_ids": input.file_ids,
            "task_type": input.task_type,
            "content": content
        }
    except HTTPException as e:
        raise e
    except Exception as e:
        logger.error(f"Error generating content: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error generating content: {str(e)}")
    
@v1_router.post("/available-models/")
async def list_available_models():
    try:
        models = llm_manager.list_available_llms()
        return JSONResponse(
            status_code=200,
            content={
                "status": "success",
                "message": "Available models retrieved successfully",
                "data": models
            }
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error retrieving available models: {str(e)}")

# Version 2 endpoints
@v2_router.post("/ask/")
async def ask_endpoint_v2(input: AskInputV2):
    try:
        k = 3
        prompt_template = DEFAULT_PROMPT

        if input.file_ids:
            configs = get_file_configs_by_ids(input.file_ids)
            if configs:
                first_config = configs[0]
                k = first_config['k']
                prompt_template = first_config.get('prompt') if first_config.get('prompt') is not None else DEFAULT_PROMPT
            else:
                logger.info(f"No configurations found for file_ids {input.file_ids}, using default k=3")
        else:
            logger.info("No file_ids provided, using default k=3")

        if k < 1:
            raise HTTPException(status_code=400, detail="Number of chunks (k) must be at least 1")

        effective_k = k * 2 if input.deep_search else k

        response = query_chatbot_v2(
            query=input.query,
            deep_search=input.deep_search,
            file_ids=input.file_ids,
            k=effective_k,
            prompt_template=prompt_template
        )
        return JSONResponse(
            status_code=200,
            content={
                "query": input.query,
                "answer": response,
                "deep_search": input.deep_search,
                "file_ids": input.file_ids,
                "k": k,
                "prompt_used": prompt_template
            }
        )
    except HTTPException as e:
        raise e
    except Exception as e:
        logger.error(f"Error processing v2/ask query: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error processing query: {str(e)}")

@v2_router.post("/generate-content/")
async def generate_content_v2(input: GenerateContentInput):
    try:
        if input.task_type != "summary":
            raise HTTPException(status_code=400, detail="Only 'summary' task_type is supported")

        files = get_chatbot_files_by_ids(input.file_ids)
        if not files:
            raise HTTPException(status_code=404, detail="No files found with the given IDs")

        combined_text = ""
        for file in files:
            file_name = file["file_name"]
            chunk_path = file["chunking_document_path"]
            file_extension = os.path.splitext(file_name)[1].lower()
            if file_extension not in [".pdf", ".docx"]:
                raise HTTPException(status_code=400, detail=f"Unsupported file type: {file_name}")

            chunks = load_chunks(chunk_path)
            file_text = "\n".join(chunks)
            combined_text += f"\n\n--- Document: {file_name} ---\n{file_text}"

        total_tokens = estimate_tokens(combined_text)
        max_tokens = 2000

        if total_tokens <= max_tokens:
            content = generate_summary_segment(combined_text)
        else:
            segments = split_into_segments(combined_text, max_tokens)
            partial_summaries = [generate_summary_segment(segment) for segment in segments]
            content = merge_summaries(partial_summaries)

        return {
            "file_ids": input.file_ids,
            "task_type": input.task_type,
            "content": content
        }
    except HTTPException as e:
        raise e
    except Exception as e:
        logger.error(f"Error generating content: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error generating content: {str(e)}")

@v2_router.post("/file-config/")
async def update_file_configuration(config_input: FileConfigInput):
    try:
        if config_input.prompt is not None and config_input.prompt.strip():
            if not validate_prompt(config_input.prompt):
                raise HTTPException(
                    status_code=400,
                    detail="Custom prompt must include {history_text}, {context}, and {query} placeholders"
                )

        if config_input.k is not None and config_input.k < 1:
            raise HTTPException(status_code=400, detail="Number of chunks (k) must be at least 1")

        success = update_file_config(
            file_id=config_input.file_id,
            k=config_input.k,
            prompt=config_input.prompt
        )
        if not success:
            raise HTTPException(status_code=404, detail=f"No file found with ID {config_input.file_id}")
        config = get_file_config(config_input.file_id)
        return {"message": f"Configuration updated for file ID {config_input.file_id}", "config": config}
    except HTTPException as e:
        raise e
    except Exception as e:
        logger.error(f"Error updating file configuration: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error updating file configuration: {str(e)}")

@v2_router.post("/file-config/{file_id}")
async def get_file_configuration(file_id: int):
    try:
        config = get_file_config(file_id)
        if not config:
            return {"config": {"file_id": file_id, "k": 3, "prompt": None, "updated_at": None}}
        return {"config": config}
    except Exception as e:
        logger.error(f"Error retrieving file configuration: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error retrieving file configuration: {str(e)}")

@v2_router.post("/file-configs/")
async def get_all_file_configurations():
    try:
        configs = get_all_file_configs()
        return {
            "message": "All configurations retrieved",
            "configs": configs,
            "default_behavior": {
                "k": 3,
                "prompt": DEFAULT_PROMPT
            }
        }
    except Exception as e:
        logger.error(f"Error retrieving all file configurations: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error retrieving all file configurations: {str(e)}")

@v2_router.post("/reset-configs/")
async def reset_all_configurations():
    try:
        configs = get_all_file_configs()
        if not configs:
            return {"message": "No configurations to reset"}
        
        for config in configs:
            success = update_file_config(
                file_id=config['file_id'],
                k=3,
                prompt=None
            )
            if not success:
                logger.warning(f"Failed to reset configuration for file ID {config['file_id']}")
        
        return {"message": "All configurations reset to version 1 defaults (k=3, prompt=None)"}
    except Exception as e:
        logger.error(f"Error resetting configurations: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error resetting configurations: {str(e)}")

# Additional endpoints
@app.delete("/delete-folder/{folder_id}")
async def delete_folder_endpoint(folder_id: int):
    try:
        logger.info(f"Received request to delete folder with ID {folder_id}")
        success, deleted_files, deleted_folders = delete_folder(folder_id)
        if not success:
            logger.warning(f"Folder with ID {folder_id} not found")
            raise HTTPException(status_code=404, detail=f"Folder with ID {folder_id} not found")
        
        logger.info(f"Successfully deleted folder with ID {folder_id}")
        return {
            "message": f"Folder with ID {folder_id} deleted successfully",
            "deleted_files": deleted_files,
            "deleted_folders": deleted_folders
        }
    except ValueError as ve:
        logger.error(f"Validation error deleting folder: {str(ve)}")
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        logger.error(f"Error deleting folder: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Error deleting folder: {str(e)}")

@app.put("/update-folder/{folder_id}")
async def update_folder_endpoint(folder_id: int, request: UpdateFolderRequest):
    try:
        success = update_folder_name(folder_id, request.name)
        if not success:
            raise HTTPException(status_code=404, detail=f"Folder with ID {folder_id} not found")
            
        return {
            "message": f"Folder with ID {folder_id} updated successfully",
            "name": request.name
        }
    except ValueError as ve:
        logger.error(f"Validation error updating folder: {str(ve)}")
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        logger.error(f"Error updating folder: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Error updating folder: {str(e)}")

@app.post("/health/")
async def health_check():
    return {"status": "API is running"}

def save_file_to_disk(file: UploadFile) -> str:
    file_path = os.path.join(UPLOAD_DIR, file.filename)
    with open(file_path, "wb") as f:
        file_content = file.file.read()
        f.write(file_content)
    return file_path, file_content

@app.post("/files/")
async def get_files():
    try:
        files = get_all_chatbot_files()
        for file in files:
            file['show_in_menu'] = bool(file['show_in_menu'])
        return JSONResponse(
            status_code=200,
            content={"files": files}
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error retrieving files: {str(e)}")

# Register versioned routers
app.include_router(v1_router)
app.include_router(v2_router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)