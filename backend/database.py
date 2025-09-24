# database.py
import os
from datetime import datetime
from typing import List, Dict, Optional, Tuple
import atexit

from sqlalchemy import create_engine, text, inspect, MetaData, Table, Column, Integer, Text as SA_Text, ForeignKey
from sqlalchemy.engine import Engine, Row
from sqlalchemy.exc import SQLAlchemyError

DOCUMENT_CHATBOT_CONNECTION_STRING = "YOUR MS SQL ENGINE CONNECTION STRING"
engine: Engine = create_engine(DOCUMENT_CHATBOT_CONNECTION_STRING, future=True)
metadata = MetaData()

# Define tables (DDL via SQLAlchemy Core)
chatbot_folders = Table(
    "chatbot_folders",
    metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("name", SA_Text, nullable=False),
    Column("parent_id", Integer, ForeignKey("chatbot_folders.id", ondelete="NO ACTION"), nullable=True),
)

chatbot_files = Table(
    "chatbot_files",
    metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("file_name", SA_Text, nullable=False),
    Column("pdf_document_path", SA_Text, nullable=False),
    Column("chunking_document_path", SA_Text, nullable=False),
    Column("faiss_doc_path", SA_Text, nullable=False),
    Column("chunking_method", SA_Text, nullable=False),
    Column("number_of_chunks", Integer, nullable=False),
    Column("date_of_creation", SA_Text, nullable=False),
    Column("show_in_menu", Integer, nullable=False, default=0),
    Column("folder_id", Integer, ForeignKey("chatbot_folders.id", ondelete="SET NULL"), nullable=True),
)

file_configurations = Table(
    "file_configurations",
    metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("file_id", Integer, ForeignKey("chatbot_files.id", ondelete="CASCADE"), nullable=False),
    Column("k", Integer, nullable=True),
    Column("prompt", SA_Text, nullable=True),
    Column("updated_at", SA_Text, nullable=False),
)

def initialize_database():
    try:
        # Create tables if they do not exist
        metadata.create_all(engine)
    except SQLAlchemyError as e:
        print(f"Error initializing database: {str(e)}")
        raise

# Call initialization at startup
initialize_database()

# Utility helpers
def _row_to_dict(row: Row) -> Dict:
    return dict(row._mapping)

def _rows_to_dicts(rows: List[Row]) -> List[Dict]:
    return [dict(r._mapping) for r in rows]

# Chatbot Files Functions
def insert_chatbot_file(
    file_name: str,
    pdf_document_path: str,
    chunking_document_path: str,
    faiss_doc_path: str,
    chunking_method: str,
    number_of_chunks: int,
    show_in_menu: bool = False,
    folder_id: Optional[int] = None,
) -> int:
    try:
        date_of_creation = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        with engine.begin() as conn:
            result = conn.execute(
                chatbot_files.insert().values(
                    file_name=file_name,
                    pdf_document_path=pdf_document_path,
                    chunking_document_path=chunking_document_path,
                    faiss_doc_path=faiss_doc_path,
                    chunking_method=chunking_method,
                    number_of_chunks=number_of_chunks,
                    date_of_creation=date_of_creation,
                    show_in_menu=int(show_in_menu),
                    folder_id=folder_id,
                )
            )
            return result.inserted_primary_key[0]
    except SQLAlchemyError as e:
        print(f"Database error during insert: {str(e)}")
        raise

def get_all_chatbot_files() -> List[Dict]:
    try:
        with engine.connect() as conn:
            rows = conn.execute(chatbot_files.select()).all()
            return _rows_to_dicts(rows)
    except SQLAlchemyError as e:
        print(f"Database error during fetch all: {str(e)}")
        raise

def get_chatbot_file_by_name_and_method(file_name: str, chunking_method: str) -> Optional[Dict]:
    try:
        with engine.connect() as conn:
            row = conn.execute(
                chatbot_files.select()
                .where(chatbot_files.c.file_name == file_name)
                .where(chatbot_files.c.chunking_method == chunking_method)
            ).fetchone()
            return _row_to_dict(row) if row else None
    except SQLAlchemyError as e:
        print(f"Database error during fetch by name and method: {str(e)}")
        raise

def get_chatbot_files_by_ids(pdf_ids: List[int]) -> List[Dict]:
    try:
        if not pdf_ids:
            return []
        with engine.connect() as conn:
            rows = conn.execute(
                chatbot_files.select().where(chatbot_files.c.id.in_(pdf_ids))
            ).all()
            return _rows_to_dicts(rows)
    except SQLAlchemyError as e:
        print(f"Database error during fetch by IDs: {str(e)}")
        raise

def get_chatbot_file_by_id(pdf_id: int) -> Optional[Dict]:
    try:
        with engine.connect() as conn:
            row = conn.execute(
                chatbot_files.select().where(chatbot_files.c.id == pdf_id)
            ).fetchone()
            return _row_to_dict(row) if row else None
    except SQLAlchemyError as e:
        print(f"Database error during fetch by ID: {str(e)}")
        raise

def delete_chatbot_file(pdf_id: int) -> bool:
    try:
        with engine.begin() as conn:
            exists = conn.execute(
                text("SELECT COUNT(*) AS cnt FROM chatbot_files WHERE id = :id"),
                {"id": pdf_id},
            ).scalar_one()
            if not exists:
                print(f"No file found with ID {pdf_id} for deletion")
                return False

            file_row = conn.execute(
                text("""
                    SELECT pdf_document_path, chunking_document_path, faiss_doc_path
                    FROM chatbot_files WHERE id = :id
                """),
                {"id": pdf_id},
            ).mappings().fetchone()

            # Delete associated files on disk
            for file_path in [
                file_row["pdf_document_path"],
                file_row["chunking_document_path"],
                file_row["faiss_doc_path"],
            ]:
                try:
                    if file_path and os.path.exists(file_path):
                        os.remove(file_path)
                        print(f"Deleted file on disk: {file_path}")
                except OSError as oe:
                    print(f"Error deleting file on disk {file_path}: {str(oe)}")

            # Delete the file record; configurations cascade via FK
            conn.execute(
                text("DELETE FROM chatbot_files WHERE id = :id"),
                {"id": pdf_id},
            )
            print(f"Deleted file with ID {pdf_id} from chatbot_files and its configuration from file_configurations (via cascade)")
            return True
    except SQLAlchemyError as e:
        print(f"Database error during file deletion: {str(e)}")
        raise

def update_chatbot_file(pdf_id: int, show_in_menu: Optional[bool] = None, folder_id: Optional[int] = None) -> bool:
    try:
        with engine.begin() as conn:
            exists = conn.execute(
                text("SELECT COUNT(*) FROM chatbot_files WHERE id = :id"),
                {"id": pdf_id},
            ).scalar_one()
            if not exists:
                return False

            # Validate folder if provided
            if folder_id is not None:
                folder_exists = conn.execute(
                    text("SELECT COUNT(*) FROM chatbot_folders WHERE id = :fid"),
                    {"fid": folder_id},
                ).scalar_one()
                if not folder_exists:
                    raise ValueError(f"Folder with ID {folder_id} does not exist")

            updates = {}
            if show_in_menu is not None:
                updates["show_in_menu"] = int(show_in_menu)
            if folder_id is not None:
                updates["folder_id"] = folder_id

            if not updates:
                return False

            result = conn.execute(
                chatbot_files.update().where(chatbot_files.c.id == pdf_id).values(**updates)
            )
            return result.rowcount > 0
    except SQLAlchemyError as e:
        print(f"Database error during file update: {str(e)}")
        raise

def update_pdf_folder(pdf_id: int, folder_id: Optional[int]) -> bool:
    try:
        with engine.begin() as conn:
            # ensure file exists
            exists = conn.execute(
                text("SELECT COUNT(*) AS cnt FROM chatbot_files WHERE id = :id"),
                {"id": pdf_id},
            ).scalar_one()
            if not exists:
                return False

            # validate folder_id (if provided)
            if folder_id is not None:
                folder_exists = conn.execute(
                    text("SELECT COUNT(*) AS cnt FROM chatbot_folders WHERE id = :fid"),
                    {"fid": folder_id},
                ).scalar_one()
                if not folder_exists:
                    raise ValueError(f"Folder with ID {folder_id} does not exist")

            result = conn.execute(
                text("UPDATE chatbot_files SET folder_id = :folder_id WHERE id = :id"),
                {"folder_id": folder_id, "id": pdf_id},
            )
            return result.rowcount > 0
    except (SQLAlchemyError, ValueError) as e:
        print(f"Database error during folder update: {str(e)}")
        raise
            
    

# Folder Functions
def add_folder(name: str, parent_id: Optional[int] = None) -> int:
    try:
        with engine.begin() as conn:
            if parent_id is not None:
                parent_exists = conn.execute(
                    text("SELECT COUNT(*) FROM chatbot_folders WHERE id = :pid"),
                    {"pid": parent_id},
                ).scalar_one()
                if not parent_exists:
                    raise ValueError(f"Parent folder with ID {parent_id} does not exist")

            result = conn.execute(
                chatbot_folders.insert().values(name=name, parent_id=parent_id)
            )
            return result.inserted_primary_key[0]
    except SQLAlchemyError as e:
        print(f"Database error during folder insert: {str(e)}")
        raise

def build_folder_tree() -> Dict:
    """
    Builds a folder tree structure where each folder includes its children based on parent_id.
    Returns a dictionary with root folders as keys and their data (including children) as values.
    """
    try:
        with engine.connect() as conn:
            rows = conn.execute(
                text("SELECT id, name, parent_id FROM chatbot_folders")
            ).mappings().all()

        folder_map = {}
        for r in rows:
            fid, fname, parent_id = r["id"], r["name"], r["parent_id"]
            folder_map[fid] = {"id": fid, "name": fname, "parent_id": parent_id, "children": []}

        tree = {}
        for folder in folder_map.values():
            if folder["parent_id"] is None:
                tree[folder["name"]] = folder
            else:
                parent = folder_map.get(folder["parent_id"])
                if parent:
                    parent["children"].append(folder)

        return tree if folder_map else {}
    except SQLAlchemyError as e:
        print(f"Database error during folder tree build: {str(e)}")
        raise

def get_folders(parent_id: Optional[int] = None, level: int = 0, folder_list: Optional[List] = None) -> List[tuple]:
    if folder_list is None:
        folder_list = []
    try:
        with engine.connect() as conn:
            if parent_id is None:
                rows = conn.execute(
                    text("SELECT id, name FROM chatbot_folders WHERE parent_id IS NULL")
                ).all()
            else:
                rows = conn.execute(
                    text("SELECT id, name FROM chatbot_folders WHERE parent_id = :pid"),
                    {"pid": parent_id},
                ).all()

        for r in rows:
            fid, fname = r._mapping["id"], r._mapping["name"]
            folder_list.append((fid, fname, level))
            get_folders(fid, level + 1, folder_list)
        return folder_list
    except SQLAlchemyError as e:
        print(f"Database error during folder fetch: {str(e)}")
        raise

def get_files_in_folder(folder_id: Optional[int]) -> List[Dict]:
    try:
        with engine.connect() as conn:
            if folder_id is None:
                rows = conn.execute(
                    text("SELECT * FROM chatbot_files WHERE folder_id IS NULL")
                ).mappings().all()
            else:
                rows = conn.execute(
                    text("SELECT * FROM chatbot_files WHERE folder_id = :fid"),
                    {"fid": folder_id},
                ).mappings().all()
            return [dict(r) for r in rows]
    except SQLAlchemyError as e:
        print(f"Database error during file fetch by folder: {str(e)}")
        raise

def delete_folder(folder_id: int) -> Tuple[bool, List[int], List[int]]:
    """
    Recursively deletes a folder, its subfolders, and all associated files.
    Returns a tuple of (success, list of deleted file IDs, list of deleted folder IDs).
    """
    try:
        deleted_file_ids: List[int] = []
        deleted_folder_ids: List[int] = []

        with engine.begin() as conn:
            exists = conn.execute(
                text("SELECT COUNT(*) FROM chatbot_folders WHERE id = :id"),
                {"id": folder_id},
            ).scalar_one()
            if not exists:
                print(f"No folder found with ID {folder_id} for deletion")
                return False, [], []

            # Get immediate subfolders
            subfolders = conn.execute(
                text("SELECT id FROM chatbot_folders WHERE parent_id = :pid"),
                {"pid": folder_id},
            ).mappings().all()

        # Recurse outside the transaction to avoid deep nested tx; each call uses its own transaction
        for sub in subfolders:
            sub_id = sub["id"]
            success, sub_deleted_files, sub_deleted_folders = delete_folder(sub_id)
            if success:
                deleted_file_ids.extend(sub_deleted_files)
                deleted_folder_ids.extend(sub_deleted_folders)
                deleted_folder_ids.append(sub_id)

        # Now delete files in this folder and the folder itself
        with engine.begin() as conn:
            files = conn.execute(
                text("""
                    SELECT id, pdf_document_path, chunking_document_path, faiss_doc_path
                    FROM chatbot_files WHERE folder_id = :fid
                """),
                {"fid": folder_id},
            ).mappings().all()

            for file in files:
                file_id = file["id"]
                for file_path in [file["pdf_document_path"], file["chunking_document_path"], file["faiss_doc_path"]]:
                    try:
                        if file_path and os.path.exists(file_path):
                            os.remove(file_path)
                            print(f"Deleted file on disk: {file_path}")
                    except OSError as oe:
                        print(f"Error deleting file on disk {file_path}: {str(oe)}")

                conn.execute(text("DELETE FROM chatbot_files WHERE id = :id"), {"id": file_id})
                deleted_file_ids.append(file_id)
                print(f"Deleted file with ID {file_id} from chatbot_files and its configuration from file_configurations (via cascade)")

            # Delete folder
            conn.execute(text("DELETE FROM chatbot_folders WHERE id = :id"), {"id": folder_id})
            print(f"Deleted folder with ID {folder_id} from database")
            deleted_folder_ids.append(folder_id)

        return True, deleted_file_ids, deleted_folder_ids

    except SQLAlchemyError as e:
        print(f"Database error during folder deletion: {str(e)}")
        raise
    except Exception as e:
        print(f"Unexpected error during folder deletion: {str(e)}")
        raise

def update_folder_name(folder_id: int, new_name: str) -> bool:
    try:
        if not new_name or new_name.strip() == "":
            raise ValueError("Folder name cannot be empty")

        with engine.begin() as conn:
            exists = conn.execute(
                text("SELECT COUNT(*) FROM chatbot_folders WHERE id = :id"),
                {"id": folder_id},
            ).scalar_one()
            if not exists:
                print(f"No folder found with ID {folder_id} for name update")
                return False

            result = conn.execute(
                text("UPDATE chatbot_folders SET name = :name WHERE id = :id"),
                {"name": new_name.strip(), "id": folder_id},
            )
            print(f"Updated folder name for ID {folder_id} to {new_name}")
            return result.rowcount > 0
    except SQLAlchemyError as e:
        print(f"Database error during folder name update: {str(e)}")
        raise
    except ValueError as ve:
        print(f"Validation error during folder name update: {str(ve)}")
        raise

# File Configuration Functions
def insert_file_config(file_id: int, k: Optional[int] = 3, prompt: Optional[str] = None) -> int:
    try:
        with engine.begin() as conn:
            # Verify file exists
            file_exists = conn.execute(
                text("SELECT COUNT(*) FROM chatbot_files WHERE id = :id"),
                {"id": file_id},
            ).scalar_one()
            if not file_exists:
                print(f"No file found with ID {file_id} for configuration insert")
                raise ValueError(f"File ID {file_id} does not exist")

            updated_at = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
            result = conn.execute(
                file_configurations.insert().values(
                    file_id=file_id,
                    k=k,
                    prompt=prompt,
                    updated_at=updated_at,
                )
            )
            config_id = result.inserted_primary_key[0]
            print(f"Inserted configuration for file ID {file_id} with config ID {config_id}")
            return config_id
    except (SQLAlchemyError, ValueError) as e:
        print(f"Database error during config insert: {str(e)}")
        raise

def update_file_config(file_id: int, k: Optional[int] = None, prompt: Optional[str] = None) -> bool:
    try:
        with engine.begin() as conn:
            file_exists = conn.execute(
                text("SELECT COUNT(*) FROM chatbot_files WHERE id = :id"),
                {"id": file_id},
            ).scalar_one()
            if not file_exists:
                print(f"No file found with ID {file_id} for configuration update")
                return False

            config_exists = conn.execute(
                text("SELECT COUNT(*) FROM file_configurations WHERE file_id = :id"),
                {"id": file_id},
            ).scalar_one()

            if not config_exists:
                print(f"No configuration found for file ID {file_id}, inserting new config")
                insert_file_config(file_id, k, prompt)
                return True

            updates = {}
            if k is not None:
                if k < 1:
                    raise ValueError("Number of chunks (k) must be at least 1")
                updates["k"] = k
            if prompt is not None:
                updates["prompt"] = prompt

            if not updates:
                print(f"No updates provided for file ID {file_id}")
                return True

            updates["updated_at"] = datetime.now().strftime('%Y-%m-%d %H:%M:%S')

            result = conn.execute(
                file_configurations.update()
                .where(file_configurations.c.file_id == file_id)
                .values(**updates)
            )
            print(f"Updated configuration for file ID {file_id}: k={k}, prompt={'set' if prompt else 'unchanged'}")
            return result.rowcount > 0
    except (SQLAlchemyError, ValueError) as e:
        print(f"Database error during config update: {str(e)}")
        raise

def get_file_config(file_id: int) -> Optional[Dict]:
    try:
        with engine.connect() as conn:
            row = conn.execute(
                text("SELECT * FROM file_configurations WHERE file_id = :id"),
                {"id": file_id},
            ).mappings().fetchone()
            if row:
                print(f"Retrieved configuration for file ID {file_id}")
                return dict(row)
            print(f"No configuration found for file ID {file_id}")
            return None
    except SQLAlchemyError as e:
        print(f"Database error during config fetch: {str(e)}")
        raise

def get_all_file_configs() -> List[Dict]:
    try:
        with engine.connect() as conn:
            rows = conn.execute(text("SELECT * FROM file_configurations")).mappings().all()
            print(f"Retrieved {len(rows)} file configurations")
            return [dict(r) for r in rows]
    except SQLAlchemyError as e:
        print(f"Database error during fetch all configs: {str(e)}")
        raise

def get_file_configs_by_ids(file_ids: List[int]) -> List[Dict]:
    try:
        if not file_ids:
            print("No file IDs provided for fetching configurations")
            return []
        with engine.connect() as conn:
            rows = conn.execute(
                file_configurations.select().where(file_configurations.c.file_id.in_(file_ids))
            ).all()
            return _rows_to_dicts(rows)
    except SQLAlchemyError as e:
        print(f"Database error during fetch configs by IDs: {str(e)}")
        raise

def delete_file_config(file_id: int) -> bool:
    try:
        with engine.begin() as conn:
            exists = conn.execute(
                text("SELECT COUNT(*) FROM file_configurations WHERE file_id = :id"),
                {"id": file_id},
            ).scalar_one()
            if not exists:
                print(f"No configuration found for file ID {file_id} for deletion")
                return False
            result = conn.execute(
                text("DELETE FROM file_configurations WHERE file_id = :id"),
                {"id": file_id},
            )
            print(f"Deleted configuration for file ID {file_id}")
            return result.rowcount > 0
    except SQLAlchemyError as e:
        print(f"Database error during config delete: {str(e)}")
        raise

# Close connection at exit
def close_connection():
    try:
        engine.dispose()
        print("Database engine disposed")
    except SQLAlchemyError as e:
        print(f"Error disposing database engine: {str(e)}")
        raise

atexit.register(close_connection)
