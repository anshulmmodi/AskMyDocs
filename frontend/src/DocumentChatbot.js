import React, { useState, useRef, useEffect, useCallback } from 'react';
import axios from "axios";
import { IoTrashOutline, IoFolderOutline, IoChevronForward, IoSettingsOutline, IoSend } from 'react-icons/io5';
import { ImSpinner2 } from 'react-icons/im';
import { FaChevronUp, FaChevronRight } from 'react-icons/fa';
import { RiCloseLargeLine } from 'react-icons/ri';
import { MessageSquarePlus } from 'lucide-react';
import { LuFilter } from "react-icons/lu";
import { API_BASE_URL } from './constants/API';
import { MdOutlineFileUpload, MdOutlineEdit } from "react-icons/md";
import './styles.css'
const API_VERSION1 = '/v1';
const API_VERSION2 = '/v2';

const FilterDropdown = ({ options, selected, onChange, onApply, onClose }) => {
  const [tempSelected, setTempSelected] = useState(new Set(selected));

  const handleSelectAll = () => {
    if (tempSelected.size === options.length) {
      setTempSelected(new Set());
    } else {
      setTempSelected(new Set(options));
    }
  };

  const handleOptionChange = (option) => {
    const newSelected = new Set(tempSelected);
    if (newSelected.has(option)) {
      newSelected.delete(option);
    } else {
      newSelected.add(option);
    }
    setTempSelected(newSelected);
  };

  const handleApply = () => {
    onChange(tempSelected);
    onApply();
    onClose();
  };

  return (
    <div style={{ position: 'absolute', backgroundColor: 'white', border: '1px solid #ddd', borderRadius: '4px', padding: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)', zIndex: 10, width: '200px' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
        <input type="checkbox" checked={tempSelected.size === options.length} onChange={handleSelectAll} />
        Select All
      </label>
      {options.map((option, index) => (
        <label key={index} style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <input type="checkbox" checked={tempSelected.has(option)} onChange={() => handleOptionChange(option)} />
          {option || 'N/A'}
        </label>
      ))}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
        <button onClick={handleApply} style={{ padding: '4px 8px', backgroundColor: '#1a73e8', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Apply</button>
        <button onClick={onClose} style={{ padding: '4px 8px', backgroundColor: '#f5f5f5', color: '#666', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Cancel</button>
      </div>
    </div>
  );
};

const EditFolderModal = ({ isOpen, onClose, onUpdate, folderId, initialName }) => {
  const [folderName, setFolderName] = useState(initialName || '');
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => { if (isOpen) setFolderName(initialName || ''); }, [isOpen, initialName]);

  const handleUpdate = async () => {
    if (!folderName.trim() || isUpdating) return;
    setIsUpdating(true);
    try {
      const response = await axios.put(`${API_BASE_URL}/update-folder/${folderId}`, { name: folderName });
      await onUpdate(folderId, folderName);
      onClose();
    } catch (error) { console.error("Error updating folder:", error); }
    finally { setIsUpdating(false); }
  };

  if (!isOpen) return null;

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1001 }}>
      <div style={{ backgroundColor: 'white', padding: '24px', borderRadius: '12px', width: '400px', boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ marginTop: 0, marginBottom: '20px' }}>Edit Menu Name</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><RiCloseLargeLine /></button>
        </div>
        <div style={{ marginBottom: '20px' }}>
          <label style={{ fontSize: '16px', marginBottom: '8px', display: 'block' }}>Menu Name</label>
          <input type="text" value={folderName} onChange={(e) => setFolderName(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #ddd' }} placeholder="Enter new menu name" />
        </div>
        <button onClick={handleUpdate} disabled={isUpdating || !folderName.trim()} style={{ width: '100%', padding: '12px', backgroundColor: isUpdating || !folderName.trim() ? '#ccc' : '#1a73e8', color: 'white', border: 'none', borderRadius: '8px', cursor: isUpdating || !folderName.trim() ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
          {isUpdating ? <ImSpinner2 style={{ animation: 'spin 1s linear infinite' }} /> : 'Update'}
        </button>
      </div>
    </div>
  );
};

const UploadModal = ({ isOpen, onClose, onUpload, folders, openCreateFolderModal, folderTree }) => {
  const [selectedFile, setSelectedFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [showInMenu, setShowInMenu] = useState(false);
  const [fileError, setFileError] = useState('');
  const [selectedFolderId, setSelectedFolderId] = useState(null);
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);
  const [chunkingMethod, setChunkingMethod] = useState('hybrid');
  const [chunkSize, setChunkSize] = useState(500);
  const [chunkOverlap, setChunkOverlap] = useState(100);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedFile(null);
      setShowInMenu(false);
      setFileError('');
      setSelectedFolderId(null);
      setShowAdvancedOptions(false);
      setChunkingMethod('hybrid');
      setChunkSize(500);
      setChunkOverlap(100);
    }
  }, [isOpen]);

  const handleFileSelect = (file) => {
    const allowedTypes = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    if (file && allowedTypes.includes(file.type)) {
      setSelectedFile(file);
      setFileError('');
    } else {
      setSelectedFile(null);
      setFileError('Only PDF and DOCX files are allowed.');
    }
  };

  const handleUpload = async () => {
    if (!selectedFile || isUploading) return;
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('chunking_method', chunkingMethod);
      formData.append('chunk_size', chunkSize);
      formData.append('chunk_overlap', chunkOverlap);
      formData.append('show_in_menu', showInMenu);
      formData.append('folder_id', showInMenu && selectedFolderId ? selectedFolderId : null);
      await onUpload(formData);
      onClose();
    } catch (error) {
      console.error('Upload error:', error);
      setFileError('Failed to upload document.');
    } finally {
      setIsUploading(false);
    }
  };

  const renderNestedFolderOptions = (folderData, depth = 0) => {
    const folderName = folderData.name || 'Unnamed Menu';
    const indent = '     '.repeat(depth);
    return (
      <React.Fragment key={`folder-${folderData.id}-${depth}`}>
        <option value={folderData.id}>{indent} {folderName}</option>
        {folderData.children && folderData.children.map((child) => renderNestedFolderOptions(child, depth + 1))}
      </React.Fragment>
    );
  };

  if (!isOpen) return null;

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
      <div style={{ backgroundColor: 'white', padding: '24px', borderRadius: '12px', width: '400px', boxShadow: '0 4px 6px rgba(0,0,0,0.1)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ marginTop: 0, marginBottom: '20px' }}>Upload Document</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><RiCloseLargeLine /></button>
        </div>
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <input type="checkbox" checked={showInMenu} onChange={(e) => setShowInMenu(e.target.checked)} />
            Show in Menu
          </label>
        </div>
        {showInMenu && (
          <>
            <div style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '16px', marginBottom: '8px', display: 'block' }}>Select Menu</label>
              <select value={selectedFolderId || ''} onChange={(e) => setSelectedFolderId(e.target.value ? Number(e.target.value) : null)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #ddd' }}>
                <option value="">Root</option>
                {Object.values(folderTree).map((folder) => renderNestedFolderOptions(folder, 0))}
              </select>
            </div>
            <div style={{ marginBottom: '20px' }}>
              <button onClick={openCreateFolderModal} style={{ padding: '8px', borderRadius: '8px', border: 'none', backgroundColor: '#1a73e8', color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>Create New Menu</button>
            </div>
          </>
        )}
        <div style={{ marginBottom: '20px' }}>
          <label style={{ fontSize: '16px', marginBottom: '8px', display: 'block' }}>Select Document</label>
          <input type="file" ref={fileInputRef} accept=".pdf,.docx" onChange={(e) => handleFileSelect(e.target.files[0])} style={{ display: 'none' }} />
          <button onClick={() => fileInputRef.current.click()} style={{ padding: '8px', borderRadius: '8px', border: 'none', backgroundColor: '#1a73e8', color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <MdOutlineFileUpload />
            <span>Select Document</span>
          </button>
          {selectedFile && <div style={{ marginTop: '8px', fontSize: '14px', color: '#666' }}>{selectedFile.name}</div>}
          {fileError && <div style={{ marginTop: '8px', fontSize: '12px', color: 'red' }}>{fileError}</div>}
        </div>
        <div style={{ marginBottom: '20px' }}>
          <button onClick={() => setShowAdvancedOptions(!showAdvancedOptions)} style={{ padding: '8px', borderRadius: '8px', border: 'none', backgroundColor: '#f5f5f5', color: '#1a73e8', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', width: '100%', justifyContent: 'space-between' }}>
            <span>Advanced Options</span>
            <span style={{ transform: showAdvancedOptions ? 'rotate(90deg)' : 'none', transition: 'transform 0.2s' }}><FaChevronRight /> </span>
          </button>
          {showAdvancedOptions && (
            <div style={{ marginTop: '12px', padding: '12px', border: '1px solid #ddd', borderRadius: '8px' }}>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ fontSize: '16px', marginBottom: '8px', display: 'block' }}>Chunking Method</label>
                <select value={chunkingMethod} onChange={(e) => setChunkingMethod(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #ddd' }}>
                  <option value="hybrid">Hybrid</option>
                </select>
              </div>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ fontSize: '16px', marginBottom: '8px', display: 'block' }}>Chunk Size</label>
                <input type="number" value={chunkSize} onChange={(e) => setChunkSize(Number(e.target.value))} min="100" style={{ width: '95%', padding: '8px', borderRadius: '8px', border: '1px solid #ddd' }} placeholder="Enter chunk size" />
              </div>
              <div>
                <label style={{ fontSize: '16px', marginBottom: '8px', display: 'block' }}>Chunk Overlap</label>
                <input type="number" value={chunkOverlap} onChange={(e) => setChunkOverlap(Number(e.target.value))} min="0" style={{ width: '95%', padding: '8px', borderRadius: '8px', border: '1px solid #ddd' }} placeholder="Enter chunk overlap" />
              </div>
            </div>
          )}
        </div>
        <button onClick={handleUpload} disabled={isUploading || !selectedFile} style={{ width: '100%', padding: '12px', backgroundColor: isUploading || !selectedFile ? '#ccc' : '#1a73e8', color: 'white', border: 'none', borderRadius: '8px', cursor: isUploading || !selectedFile ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
          {isUploading ? <ImSpinner2 style={{ animation: 'spin 1s linear infinite' }} /> : 'Upload'}
        </button>
      </div>
    </div>
  );
};

const CreateFolderModal = ({ isOpen, onClose, onCreate, folderTree }) => {
  const [folderName, setFolderName] = useState('');
  const [parentFolderId, setParentFolderId] = useState(null);

  const handleCreate = async () => {
    if (!folderName.trim()) return;
    try {
      const payload = { name: folderName, parent_id: parentFolderId || null };
      const response = await axios.post(`${API_BASE_URL}${API_VERSION1}/folders/`, payload);
      const newFolder = { id: response.data.folder_id, name: response.data.name || folderName, parent_id: response.data.parent_id ?? parentFolderId ?? null };
      onCreate(newFolder);
      setFolderName('');
      setParentFolderId(null);
      onClose();
    } catch (error) { console.error("Error creating folder:", error); }
  };

  const renderNestedFolderOptions = (folderData, depth = 0) => {
    const folderName = folderData.name || 'Unnamed Menu';
    const indent = '     '.repeat(depth);
    return (
      <React.Fragment key={`folder-${folderData.id}-${depth}`}>
        <option value={folderData.id}>{indent} {folderName}</option>
        {folderData.children && folderData.children.map((child) => renderNestedFolderOptions(child, depth + 1))}
      </React.Fragment>
    );
  };

  if (!isOpen) return null;

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1001 }}>
      <div style={{ backgroundColor: 'white', padding: '24px', borderRadius: '12px', width: '400px', boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ marginTop: 0, marginBottom: '20px' }}>Create New Menu</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><RiCloseLargeLine /></button>
        </div>
        <div style={{ marginBottom: '20px' }}>
          <label style={{ fontSize: '16px', marginBottom: '8px', display: 'block' }}>Menu Name</label>
          <input type="text" value={folderName} onChange={(e) => setFolderName(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #ddd' }} placeholder="Enter menu name" />
        </div>
        <div style={{ marginBottom: '20px' }}>
          <label style={{ fontSize: '16px', marginBottom: '8px', display: 'block' }}>Select Menu</label>
          <select value={parentFolderId || ''} onChange={(e) => setParentFolderId(e.target.value ? Number(e.target.value) : null)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #ddd' }}>
            <option value="">Root</option>
            {Object.values(folderTree).map((folder) => renderNestedFolderOptions(folder, 0))}
          </select>
        </div>
        <button onClick={handleCreate} style={{ width: '100%', padding: '12px', backgroundColor: '#1a73e8', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer' }}>Create Menu</button>
      </div>
    </div>
  );
};

const EditDocumentModal = ({ isOpen, onClose, onEdit, initialData = {}, folderTree, setMessages }) => {
  const [showInMenu, setShowInMenu] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedFolderId, setSelectedFolderId] = useState(null);
  const [numberOfChunks, setNumberOfChunks] = useState(3);
  const [prompt, setPrompt] = useState('');
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);

  const fetchFileConfig = async () => {
    try {
      setIsLoadingConfig(true);
      const configResponse = await axios.post(`${API_BASE_URL}${API_VERSION2}/file-config/${initialData.id}`);
      const config = configResponse.data.config;
      setNumberOfChunks(config.k || 3);
      if (config.prompt) {
        setPrompt(config.prompt);
      } else {
        const defaultPromptResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/default-prompt/`);
        setPrompt(defaultPromptResponse.data);
      }
    } catch (error) {
      console.error('Error fetching file config or default prompt:', error);
      setMessages((prev) => [
        ...prev,
        { type: 'bot', content: `Error fetching file configuration: ${error.response?.data?.detail || error.message}`, timestamp: new Date().toLocaleTimeString() }
      ]);
    } finally {
      setIsLoadingConfig(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setShowInMenu(initialData.show_in_menu || false);
      setSelectedFolderId(initialData.folder_id || null);
      setNumberOfChunks(3);
      setPrompt('');
      if (initialData.id) {
        fetchFileConfig();
      }
    }
  }, [isOpen, initialData, setMessages]);

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await onEdit(initialData.id, {
        show_in_menu: showInMenu,
        folder_id: showInMenu ? selectedFolderId : null
      });
      await axios.post(`${API_BASE_URL}${API_VERSION2}/file-config/`, {
        file_id: initialData.id,
        k: numberOfChunks,
        prompt: prompt.trim() || null
      });
      onClose();
    } catch (error) {
      console.error('Error saving document edits or file config:', error);
      setMessages((prev) => [
        ...prev,
        { type: 'bot', content: `Error saving document or configuration: ${error.response?.data?.detail || error.message}`, timestamp: new Date().toLocaleTimeString() }
      ]);
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    if (isSaving || isLoadingConfig) return;
    setIsLoadingConfig(true);
    try {
      await axios.post(`${API_BASE_URL}${API_VERSION2}/reset-configs/`, {
        file_id: initialData.id
      });
      await fetchFileConfig();
      setMessages((prev) => [
        ...prev,
        { type: 'bot', content: 'File configuration reset successfully!', timestamp: new Date().toLocaleTimeString() }
      ]);
    } catch (error) {
      console.error('Error resetting file configuration:', error);
      setMessages((prev) => [
        ...prev,
        { type: 'bot', content: `Error resetting file configuration: ${error.response?.data?.detail || error.message}`, timestamp: new Date().toLocaleTimeString() }
      ]);
    } finally {
      setIsLoadingConfig(false);
    }
  };

  const renderNestedFolderOptions = (folderData, depth = 0) => {
    const folderName = folderData.name || 'Unnamed Menu';
    const indent = '     '.repeat(depth);
    return (
      <React.Fragment key={`folder-${folderData.id}-${depth}`}>
        <option value={folderData.id}>
          {indent} {folderName}
        </option>
        {folderData.children &&
          folderData.children.map((child) => renderNestedFolderOptions(child, depth + 1))}
      </React.Fragment>
    );
  };

  if (!isOpen) return null;

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
      <div style={{ backgroundColor: 'white', padding: '24px', borderRadius: '12px', width: '400px', boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ marginTop: 0, marginBottom: '20px' }}>{initialData.file_name}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><RiCloseLargeLine /></button>
        </div>
        <div style={{ marginBottom: '20px' }}>
          <label style={{ fontSize: '16px', marginBottom: '8px', display: 'block' }}>Chunking Method</label>
          <div style={{ padding: '8px', border: '1px solid #ddd', borderRadius: '8px', backgroundColor: '#f5f5f5' }}>{initialData.chunking_method || 'N/A'}</div>
        </div>
        <div style={{ marginBottom: '20px' }}>
          <label style={{ fontSize: '16px', marginBottom: '8px', display: 'block' }}>Number of Chunks for Processing</label>
          <input
            type="number"
            value={numberOfChunks === '' ? '' : numberOfChunks}
            onChange={(e) => {
              const value = e.target.value;
              if (value === '') {
                setNumberOfChunks('');
              } else {
                const num = Number(value);
                if (!isNaN(num)) {
                  setNumberOfChunks(num);
                }
              }
            }} min="1"
            style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #ddd' }}
            disabled={isLoadingConfig}
          />
        </div>
        <div style={{ marginBottom: '20px' }}>
          <label style={{ fontSize: '16px', marginBottom: '8px', display: 'block' }}>Prompt</label>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #ddd', minHeight: '100px', resize: 'vertical' }}
            placeholder="Enter custom prompt"
            disabled={isLoadingConfig}
          />
        </div>
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <input type="checkbox" checked={showInMenu} onChange={(e) => setShowInMenu(e.target.checked)} />
            Show in Menu
          </label>
        </div>
        {showInMenu && (
          <div style={{ marginBottom: '20px' }}>
            <label style={{ fontSize: '16px', marginBottom: '8px', display: 'block' }}>Menu</label>
            <select
              value={selectedFolderId || ''}
              onChange={(e) => setSelectedFolderId(e.target.value ? Number(e.target.value) : null)}
              style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #ddd' }}
            >
              <option value="">Root</option>
              {Object.values(folderTree).map((folder) => renderNestedFolderOptions(folder, 0))}
            </select>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
          <button
            onClick={handleReset}
            disabled={isSaving || isLoadingConfig}
            style={{
              width: '100%',
              padding: '12px',
              backgroundColor: isSaving || isLoadingConfig ? '#ccc' : '#6c757d',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              cursor: isSaving || isLoadingConfig ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px'
            }}
          >
            {isLoadingConfig ? <ImSpinner2 style={{ animation: 'spin 1s linear infinite' }} /> : 'Reset'}
          </button>
          <button
            onClick={handleSave}
            disabled={isSaving || isLoadingConfig || numberOfChunks < 1}
            style={{
              width: '100%',
              padding: '12px',
              backgroundColor: isSaving || isLoadingConfig || numberOfChunks < 1 ? '#ccc' : '#1a73e8',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              cursor: isSaving || isLoadingConfig || numberOfChunks < 1 ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px'
            }}
          >
            {isSaving ? <ImSpinner2 style={{ animation: 'spin 1s linear infinite' }} /> : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
};

const DeleteFolderConfirmModal = ({ isOpen, onClose, folder, onDeleteFolder, setMessages }) => {
  const [isDeleting, setIsDeleting] = useState(false);

  const logMessage = useCallback((content, type = 'bot') => {
    if (typeof setMessages === 'function') {
      setMessages((prev) => [
        ...prev,
        { type, content, timestamp: new Date().toLocaleTimeString() }
      ]);
    } else {
      console.warn('setMessages is not a function, logging to console instead:', content);
    }
  }, [setMessages]);

  const handleConfirm = async () => {
    if (isDeleting || !folder || !folder.id || !/^\d+$/.test(folder.id)) {
      console.warn('Cannot delete: Invalid folder data or ID format', { folder, isDeleting });
      logMessage('Cannot delete folder: Invalid folder ID format.');
      return;
    }
    setIsDeleting(true);
    try {
      const response = await axios.delete(`${API_BASE_URL}/delete-folder/${folder.id}`, {
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      });
      await onDeleteFolder();
      logMessage(response.data.message || `Folder "${folder.name}" deleted successfully!`);
      onClose();
    } catch (error) {
      console.error('Error deleting folder:', error);
      const errorMessage = error.response?.data?.detail || error.response?.data?.message || error.response?.data?.error || error.message;
      logMessage(`Error deleting folder: ${errorMessage}`);
    } finally {
      setIsDeleting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1002 }}>
      <div style={{ backgroundColor: 'white', padding: '24px', borderRadius: '12px', width: '400px', boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{ margin: 0, fontSize: '18px' }}>Confirm Folder Deletion</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><RiCloseLargeLine /></button>
        </div>
        {folder ? (
          <>
            <p>Are you sure you want to delete the menu "{folder.name}"? This will also delete its contents.</p>
            <p style={{ color: '#dc3545', fontSize: '14px' }}>Warning: This action cannot be undone.</p>
          </>
        ) : (
          <p>Error: No folder selected for deletion.</p>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '20px' }}>
          <button onClick={onClose} disabled={isDeleting} style={{ padding: '8px 16px', backgroundColor: '#f5f5f5', color: '#666', border: 'none', borderRadius: '8px', cursor: isDeleting ? 'not-allowed' : 'pointer' }}>Cancel</button>
          <button
            onClick={handleConfirm}
            disabled={isDeleting || !folder}
            style={{
              padding: '8px 16px',
              backgroundColor: isDeleting || !folder ? '#ccc' : '#dc3545',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              cursor: isDeleting || !folder ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            {isDeleting ? <ImSpinner2 style={{ animation: 'spin 1s linear infinite' }} /> : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  );
};

const DeleteFileConfirmModal = ({ isOpen, onClose, fileName, fileId, onConfirm }) => {
  const [isDeleting, setIsDeleting] = useState(false);

  const handleConfirm = async () => {
    if (isDeleting || !fileId) {
      console.warn('Cannot delete: Missing file data or deletion in progress', { fileId, isDeleting });
      alert('Cannot delete file: Invalid file data.');
      return;
    }
    setIsDeleting(true);
    try {
      await onConfirm();
      onClose();
    } catch (error) {
      console.error('Error deleting file:', error);
      const errorMessage = error.response?.data?.detail || error.response?.data?.message || error.response?.data?.error || error.message;
      alert(`Error deleting file: ${errorMessage}`);
    } finally {
      setIsDeleting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1002 }}>
      <div style={{ backgroundColor: 'white', padding: '24px', borderRadius: '12px', width: '400px', boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{ margin: 0, fontSize: '18px' }}>Confirm File Deletion</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><RiCloseLargeLine /></button>
        </div>
        {fileName ? (
          <>
            <p>Are you sure you want to delete the file "{fileName}"?</p>
            <p style={{ color: '#dc3545', fontSize: '14px' }}>Warning: This action cannot be undone.</p>
          </>
        ) : (
          <p>Error: No file selected for deletion.</p>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '20px' }}>
          <button onClick={onClose} disabled={isDeleting} style={{ padding: '8px 16px', backgroundColor: '#f5f5f5', color: '#666', border: 'none', borderRadius: '8px', cursor: isDeleting ? 'not-allowed' : 'pointer' }}>Cancel</button>
          <button
            onClick={handleConfirm}
            disabled={isDeleting || !fileId}
            style={{
              padding: '8px 16px',
              backgroundColor: isDeleting || !fileId ? '#ccc' : '#dc3545',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              cursor: isDeleting || !fileId ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            {isDeleting ? <ImSpinner2 style={{ animation: 'spin 1s linear infinite' }} /> : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  );
};

const FolderSettingsModal = ({ isOpen, onClose, folderTree, onUpdateFolder, tableData, onDeleteFolder, setFolderTree, setTableData, setMessages }) => {
  const [folderData, setFolderData] = useState([]);
  const [isEditFolderModalOpen, setIsEditFolderModalOpen] = useState(false);
  const [editFolder, setEditFolder] = useState(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteFolder, setDeleteFolder] = useState(null);

  const fetchFolderData = useCallback(async () => {
    try {
      const [folderResponse, tableResponse, folderTreeResponse] = await Promise.all([
        axios.post(`${API_BASE_URL}${API_VERSION1}/get-folders/`),
        axios.post(`${API_BASE_URL}${API_VERSION1}/table-contents/`),
        axios.post(`${API_BASE_URL}${API_VERSION1}/folder-tree/`)
      ]);
      const folders = folderResponse.data.folders;
      const files = tableResponse.data;
      const folderTree = folderTreeResponse.data.folder_tree;
      const flattenFolderTree = (folderTree) => {
        const result = [];
        const traverse = (node) => {
          result.push({ id: node.id, name: node.name, parent_id: node.parent_id });
          if (node.children) { for (const child of node.children) { traverse(child); } }
        };
        for (const key in folderTree) { if (folderTree.hasOwnProperty(key)) { traverse(folderTree[key]); } }
        return result;
      };
      const flatFolders = flattenFolderTree(folderTree);
      const fileCountMap = files.reduce((acc, file) => { if (file.folder_id in acc) { acc[file.folder_id]++; } else { acc[file.folder_id] = 1; } return acc; }, {});
      const getParentName = (folderId) => {
        const folder = flatFolders.find(f => f.id === folderId);
        if (!folder || folder.parent_id === null) { return 'Root'; }
        const parentFolder = flatFolders.find(f => f.id === folder.parent_id);
        return parentFolder ? parentFolder.name : 'Unknown';
      };
      const folderDetails = folders.map(folder => ({
        id: folder.id,
        name: folder.name,
        parentName: getParentName(folder.id),
        numberOfFiles: fileCountMap[folder.id] || 0,
      }));
      setFolderData(folderDetails);
      setFolderTree(folderTree);
      setTableData(files);
    } catch (error) {
      console.error("Error fetching folder data:", error);
      setMessages((prev) => [
        ...prev,
        { type: 'bot', content: `Error fetching folder data: ${error.response?.data?.detail || error.message}`, timestamp: new Date().toLocaleTimeString() }
      ]);
    }
  }, [setFolderTree, setTableData, setMessages]);

  useEffect(() => { if (isOpen) { fetchFolderData(); } }, [isOpen, fetchFolderData]);

  const handleDeleteFolder = (folder) => {
    if (!folder || !folder.id || !folder.name) {
      console.error("Invalid folder data:", folder);
      setMessages((prev) => [
        ...prev,
        { type: 'bot', content: 'Cannot delete folder: Invalid folder data.', timestamp: new Date().toLocaleTimeString() }
      ]);
      return;
    }
    setDeleteFolder(folder);
    setIsDeleteModalOpen(true);
  };

  const handleFolderDeletion = useCallback(async () => {
    await onDeleteFolder();
    await fetchFolderData();
  }, [onDeleteFolder, fetchFolderData]);

  if (!isOpen) return null;

  return (
    <>
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1001 }}>
        <div style={{ backgroundColor: 'white', padding: '24px', borderRadius: '12px', width: '600px', boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ marginTop: 0, marginBottom: '20px' }}>Menu Settings</h2>
            <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><RiCloseLargeLine /></button>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ border: '1px solid #ddd', padding: '8px' }}>Menu Name</th>
                <th style={{ border: '1px solid #ddd', padding: '8px' }}>Parent Name</th>
                <th style={{ border: '1px solid #ddd', padding: '8px' }}>Number of Files</th>
                <th style={{ border: '1px solid #ddd', padding: '8px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {folderData.map((folder) => (
                <tr key={folder.id}>
                  <td style={{ border: '1px solid #ddd', padding: '8px' }}>{folder.name}</td>
                  <td style={{ border: '1px solid #ddd', padding: '8px' }}>{folder.parentName}</td>
                  <td style={{ border: '1px solid #ddd', padding: '8px' }}>{folder.numberOfFiles}</td>
                  <td style={{ border: '1px solid #ddd', padding: '8px', textAlign: 'center' }}>
                    <div style={{ display: 'inline-flex', gap: '8px' }}>
                      <button onClick={() => { setEditFolder(folder); setIsEditFolderModalOpen(true); }} style={{ padding: '6px 10px', backgroundColor: '#1a73e8', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '32px' }}><MdOutlineEdit /></button>
                      <button onClick={() => handleDeleteFolder(folder)} style={{ padding: '6px 10px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '32px' }}><IoTrashOutline /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <EditFolderModal isOpen={isEditFolderModalOpen} onClose={() => setIsEditFolderModalOpen(false)} onUpdate={(folderId, newName) => onUpdateFolder(folderId, newName, fetchFolderData)} folderId={editFolder?.id} initialName={editFolder?.name} />
      <DeleteFolderConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        folder={deleteFolder}
        onDeleteFolder={handleFolderDeletion}
        setMessages={setMessages}
      />
    </>
  );
};

const EnhancedChatUI = () => {
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [textareaRows, setTextareaRows] = useState(1);
  const [isTyping, setIsTyping] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [selectedTopic, setSelectedTopic] = useState('New Chat');
  const [expandedTopics, setExpandedTopics] = useState({});
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadedFileName, setUploadedFileName] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isCreateFolderModalOpen, setIsCreateFolderModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteItemId, setDeleteItemId] = useState(null);
  const [deleteItemName, setDeleteItemName] = useState('');
  const [isTableVisible, setIsTableVisible] = useState(false);
  const [tableData, setTableData] = useState([]);
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [selectedDocNames, setSelectedDocNames] = useState([]);
  const [folders, setFolders] = useState([]);
  const [isDocListVisible, setIsDocListVisible] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(5);
  const [filterChunkingMethod, setFilterChunkingMethod] = useState(new Set());
  const [filterFolder, setFilterFolder] = useState(new Set());
  const [showFilterDropdown, setShowFilterDropdown] = useState(null);
  const [tempInput, setTempInput] = useState('');
  const [selectedSearchType, setSelectedSearchType] = useState(null);
  const messagesEndRef = useRef(null);
  const [messageHistory, setMessageHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const textareaRef = useRef(null);
  const [folderTree, setFolderTree] = useState({});
  const [isFolderSettingsModalOpen, setIsFolderSettingsModalOpen] = useState(false);
  const [availableModels, setAvailableModels] = useState({});
  const [defaultModel, setDefaultModel] = useState(null);
  const [selectedModel, setSelectedModel] = useState(null);

  const scrollToBottom = useCallback(() => { if (messagesEndRef.current) { messagesEndRef.current.scrollIntoView({ behavior: 'smooth' }); } }, []);

  useEffect(() => { scrollToBottom(); }, [messages, isTyping, scrollToBottom]);

  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const folderResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/get-folders/`);
        const tableResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/table-contents/`);
        const folderTreeResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/folder-tree/`);

        setFolders(folderResponse.data.folders);
        setTableData(tableResponse.data.sort((a, b) =>
          new Date(b.date_of_creation) - new Date(a.date_of_creation)
        ));
        setFolderTree(folderTreeResponse.data.folder_tree);

        // 👇 fetch /available-models
        const modelsResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/available-models/`);
        const { available_models, default_model } = modelsResponse.data.data;

        setAvailableModels(available_models);
        setDefaultModel(default_model);
        setSelectedModel(default_model);
      } catch (error) {
        console.error("Error fetching initial data:", error);
      }
    };

    fetchInitialData();
  }, []);
  useEffect(() => { if (textareaRef.current) { textareaRef.current.focus(); } }, []);

  const getFolderPath = (folder, folderMap) => { const path = []; let currentFolder = folder; while (currentFolder) { path.unshift(currentFolder.name); currentFolder = folderMap[currentFolder.parent_id]; } return path; };

  const loadSelectedDocIds = useCallback(async (docIds, docNames) => {
    if (!docIds || docIds.length === 0) { setMessages((prev) => [...prev, { type: "bot", content: "No documents selected to load.", timestamp: new Date().toLocaleTimeString() }]); return; }
    try { await axios.post(`${API_BASE_URL}${API_VERSION1}/select-pdfs/`, { pdf_ids: docIds }); setSelectedDocIds(docIds); setSelectedDocNames(docNames); setUploadedFileName(null); setMessages((prev) => [...prev, { type: "bot", content: `Selected documents have been loaded. Ask me anything about them!`, timestamp: new Date().toLocaleTimeString() }]); setIsTableVisible(false); }
    catch (error) { console.error("Error loading selected document IDs:", error); setMessages((prev) => [...prev, { type: "bot", content: `Error loading documents: ${error.response?.data?.detail || error.message}`, timestamp: new Date().toLocaleTimeString() }]); }
  }, []);

  const handleModelChange = async (e) => {
    const newModel = e.target.value;
    setSelectedModel(newModel);

    try {
      await axios.post(`${API_BASE_URL}${API_VERSION1}/set-model/`, {
        model: newModel,
      });
      console.log(`✅ Model switched to: ${newModel}`);
    } catch (err) {
      console.error("❌ Failed to set model:", err);
    }
  };

  const handleFileUpload = useCallback(async (formData) => {
    try {
      const uploadResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/upload/`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setSelectedTopic('New Chat');
      setMessages([]);
      setSelectedDocIds([]);
      setSelectedDocNames([]);
      setUploadedFileName(formData.get('file').name);
      setSelectedFile(formData.get('file'));
      setIsTableVisible(false);
      setMessages((prev) => [
        ...prev,
        { type: 'bot', content: 'Document uploaded successfully! Ask me anything about it.', timestamp: new Date().toLocaleTimeString() },
      ]);
      const folderResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/get-folders/`);
      const tableResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/table-contents/`);
      const folderTreeResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/folder-tree/`);
      setFolders(folderResponse.data.folders);
      setTableData(tableResponse.data.sort((a, b) => new Date(b.date_of_creation) - new Date(a.date_of_creation)));
      setFolderTree(folderTreeResponse.data.folder_tree);
      const showInMenu = formData.get('show_in_menu') === 'true';
      const folderId = formData.get('folder_id');
      if (showInMenu && folderId) {
        const uploadedFolder = folderResponse.data.folders.find((f) => f.id === Number(folderId));
        if (uploadedFolder) {
          setSelectedTopic(uploadedFolder.name);
          setMessages((prev) => [
            ...prev,
            {
              type: 'bot',
              content: `Switched to folder: ${uploadedFolder.name}. File "${formData.get('file').name}" added.`,
              timestamp: new Date().toLocaleTimeString(),
            },
          ]);
          const newFile = tableResponse.data.find(
            (item) => item.file_name === formData.get('file').name && item.folder_id === Number(folderId)
          );
          if (newFile) {
            loadSelectedDocIds([newFile.id], [newFile.file_name]);
          }
        }
      }
    } catch (error) {
      console.error('Error uploading document:', error);
      setMessages((prev) => [
        ...prev,
        { type: 'bot', content: `Error uploading document: ${error.response?.data?.detail || error.message}`, timestamp: new Date().toLocaleTimeString() },
      ]);
    }
  }, [loadSelectedDocIds]);

  const handleDeleteFolder = useCallback(async (refreshFolderData) => {
    try {
      const [folderResponse, tableResponse, folderTreeResponse] = await Promise.all([axios.post(`${API_BASE_URL}${API_VERSION1}/get-folders/`), axios.post(`${API_BASE_URL}${API_VERSION1}/table-contents/`), axios.post(`${API_BASE_URL}${API_VERSION1}/folder-tree/`)]);
      setFolders(folderResponse.data.folders); setTableData(tableResponse.data.sort((a, b) => new Date(b.date_of_creation) - new Date(a.date_of_creation))); setFolderTree(folderTreeResponse.data.folder_tree);
      if (refreshFolderData) { await refreshFolderData(); }
      setMessages((prev) => [...prev, { type: "bot", content: "Folder and its contents deleted successfully!", timestamp: new Date().toLocaleTimeString() }]);
      if (selectedTopic !== 'New Chat') { setSelectedTopic('New Chat'); setSelectedDocIds([]); setSelectedDocNames([]); setMessages([]); }
    } catch (error) { console.error("Error refreshing data after folder deletion:", error); setMessages((prev) => [...prev, { type: "bot", content: `Error refreshing data: ${error.response?.data?.detail || error.message}`, timestamp: new Date().toLocaleTimeString() }]); }
  }, [selectedTopic]);

  const handleCreateFolder = useCallback(async (newFolder) => {
    if (!newFolder || !newFolder.name) { console.error("Invalid newFolder data:", newFolder); return; }
    try {
      setFolders((prev) => [...prev, { ...newFolder }]);
      setFolderTree((prev) => {
        const newTree = JSON.parse(JSON.stringify(prev));
        if (!newFolder.parent_id) { newTree[newFolder.name] = { id: newFolder.id, name: newFolder.name, parent_id: null, children: [], }; }
        else { const findAndAdd = (nodes) => { for (const folder of Object.values(nodes)) { if (folder.id === newFolder.parent_id) { folder.children = folder.children || []; folder.children.push({ id: newFolder.id, name: newFolder.name, parent_id: newFolder.parent_id, children: [], }); return true; } if (folder.children && findAndAdd(folder.children)) { return true; } } return false; }; findAndAdd(newTree); }
        return newTree;
      });
      setSelectedTopic(newFolder.name);
      setMessages((prev) => [...prev, { type: "bot", content: `Menu "${newFolder.name}" created. No files yet—upload one to get started!`, timestamp: new Date().toLocaleTimeString() }]);
    } catch (error) { console.error("Error creating folder:", error); setMessages((prev) => [...prev, { type: "bot", content: "Failed to create folder.", timestamp: new Date().toLocaleTimeString() }]); }
  }, []);

  const handleEditDocument = useCallback(async (id, updates) => {
    try {
      await axios.put(`${API_BASE_URL}${API_VERSION1}/update-pdf/${id}`, updates); const responseTable = await axios.post(`${API_BASE_URL}${API_VERSION1}/table-contents/`); const folderResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/get-folders/`); const folderTreeResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/folder-tree/`); const sortedData = responseTable.data.sort((a, b) => new Date(b.date_of_creation) - new Date(a.date_of_creation)); setTableData(sortedData); setFolders(folderResponse.data.folders); setFolderTree(folderTreeResponse.data.folder_tree);
      setMessages((prev) => [...prev, { type: "bot", content: "Document updated successfully!", timestamp: new Date().toLocaleTimeString() }]);
    } catch (error) { console.error("Error updating document:", error); setMessages((prev) => [...prev, { type: "bot", content: `Error updating document: ${error.response?.data?.detail || error.message}`, timestamp: new Date().toLocaleTimeString() }]); }
  }, []);

  const handleDeleteDocument = useCallback(async (id) => {
    try {
      await axios.delete(`${API_BASE_URL}${API_VERSION1}/delete-pdf/${id}`);
      const responseTable = await axios.post(`${API_BASE_URL}${API_VERSION1}/table-contents/`);
      const folderResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/get-folders/`);
      const folderTreeResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/folder-tree/`);
      const sortedData = responseTable.data.sort((a, b) => new Date(b.date_of_creation) - new Date(a.date_of_creation));
      setTableData(sortedData);
      setFolders(folderResponse.data.folders);
      setFolderTree(folderTreeResponse.data.folder_tree);
      setMessages((prev) => [...prev, { type: "bot", content: "Document deleted successfully!", timestamp: new Date().toLocaleTimeString() }]);
    } catch (error) {
      console.error("Error deleting document:", error);
      setMessages((prev) => [...prev, { type: "bot", content: `Error deleting document: ${error.response?.data?.detail || error.message}`, timestamp: new Date().toLocaleTimeString() }]);
    }
  }, []);

  const handleSend = useCallback(async () => {
    if (isTyping || (!inputValue.trim() && !uploadedFileName && selectedDocIds.length === 0)) return;
    setIsTyping(true);
    scrollToBottom();
    try {
      const response = await axios.post(`${API_BASE_URL}${API_VERSION2}/ask/`, { query: inputValue, deep_search: selectedSearchType === 'deepsearch', file_ids: selectedDocIds, }, { headers: { 'Content-Type': 'application/json' }, });
      setMessages((prev) => [...prev, { type: "user", content: inputValue, timestamp: new Date().toLocaleTimeString() }, { type: "bot", content: response.data.answer, timestamp: new Date().toLocaleTimeString() }, ...(response.data.context ? [{ type: "context", content: response.data.context, timestamp: new Date().toLocaleTimeString() }] : [])]);
      setInputValue('');
      setTextareaRows(1);
      setMessageHistory((prev) => [...prev, inputValue]);
      setHistoryIndex(messageHistory.length + 1);
      setTempInput('');
    } catch (error) { console.error("Error sending message:", error); setMessages((prev) => [...prev, { type: "bot", content: `Error sending message: ${error.response?.data?.detail || error.message}`, timestamp: new Date().toLocaleTimeString() }]); }
    finally { setIsTyping(false); }
  }, [inputValue, uploadedFileName, selectedDocIds, isTyping, selectedSearchType, messageHistory.length, scrollToBottom]);

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (messageHistory.length === 0 && !inputValue.trim()) return;
      if (inputValue.trim() && historyIndex >= messageHistory.length && !tempInput) { setTempInput(inputValue); }
      if (historyIndex > messageHistory.length - 1 && messageHistory.length > 0) { setHistoryIndex(messageHistory.length - 1); setInputValue(messageHistory[messageHistory.length - 1]); }
      else if (historyIndex > 0) { setHistoryIndex(historyIndex - 1); setInputValue(messageHistory[historyIndex - 1]); }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex < messageHistory.length - 1) { setHistoryIndex(historyIndex + 1); setInputValue(messageHistory[historyIndex + 1]); }
      else if (historyIndex <= messageHistory.length - 1 && tempInput) { setHistoryIndex(messageHistory.length); setInputValue(tempInput); }
      else { setHistoryIndex(messageHistory.length); setInputValue(''); }
    }
  };

  const toggleTopic = useCallback(async (folderName, folderId, fileId = null, fileName = null) => {
    if (!fileId) { setExpandedTopics(prev => ({ ...prev, [folderName]: !prev[folderName] })); setSelectedTopic(folderName); setMessages([]); }
    if (folderName === 'New Chat') { setSelectedDocIds([]); setSelectedDocNames([]); setMessages([]); return; }
    try {
      if (fileId && fileName) { setSelectedTopic(fileName); loadSelectedDocIds([fileId], [fileName]); }
      else {
        const response = await axios.post(`${API_BASE_URL}${API_VERSION1}/folders/${folderId}/files/`); const files = response.data.files || [];
        if (files.length > 0) { const ids = files.map(f => f.id); const names = files.map(f => f.file_name); loadSelectedDocIds(ids, names); }
        else { setMessages((prev) => [...prev, { type: "bot", content: `No files in "${folderName}". Upload a file to get started.`, timestamp: new Date().toLocaleTimeString() }]); setSelectedDocIds([]); setSelectedDocNames([]); }
      }
    } catch (error) { console.error("Error fetching files for folder:", error); setMessages((prev) => [...prev, { type: "bot", content: `Error loading files for "${folderName}": ${error.response?.data?.detail || error.message}`, timestamp: new Date().toLocaleTimeString() }]); }
  }, [loadSelectedDocIds]);

  const fetchTableData = useCallback(async () => {
    if (isTableVisible) { setIsTableVisible(false); setCurrentPage(1); setFilterChunkingMethod(new Set()); setFilterFolder(new Set()); return; }
    try { const response = await axios.post(`${API_BASE_URL}${API_VERSION1}/table-contents/`); const sortedData = response.data.sort((a, b) => new Date(b.date_of_creation) - new Date(a.date_of_creation)); setTableData(sortedData); setIsTableVisible(true); setCurrentPage(1); setFilterChunkingMethod(new Set()); setFilterFolder(new Set()); }
    catch (error) { console.error("Error fetching table data:", error); setMessages((prev) => [...prev, { type: "bot", content: "Failed to fetch table data.", timestamp: new Date().toLocaleTimeString() }]); }
  }, [isTableVisible]);

  const handleCheckboxChange = useCallback((id, name) => {
    setSelectedDocIds(prev => { const newIds = prev.includes(id) ? prev.filter(docId => docId !== id) : [...prev, id]; if (selectedTopic !== 'New Chat' && (newIds.length !== prev.length || !newIds.every(id => prev.includes(id)))) { setSelectedTopic('New Chat'); setMessages((prevMsgs) => [...prevMsgs, { type: "bot", content: "Selection modified. Starting a new chat with the updated document selection.", timestamp: new Date().toLocaleTimeString() }]); } return newIds; });
    setSelectedDocNames(prev => { const newNames = prev.includes(name) ? prev.filter(docName => docName !== name) : [...prev, name]; return newNames; });
  }, [selectedTopic]);

  const renderMessage = useCallback((message) => {
    const content = message.content.trim();
    const lines = content.split("\n").filter(line => line.trim());
    const isBulleted = lines.every(line => line.match(/^[-•]\s+/));
    const isNumbered = lines.every(line => line.match(/^\d+\.\s+/));
    return (
      <div style={{ maxWidth: '70%', padding: '12px', borderRadius: '12px', backgroundColor: message.type === 'user' ? '#1a73e8' : 'white', color: message.type === 'user' ? 'white' : 'black', boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }}>
        {isBulleted ? (
          <ul style={{ margin: 0, paddingLeft: '20px' }}>
            {lines.map((line, index) => (
              <li key={index}>{line.replace(/^[-•]\s*/, '')}</li>
            ))}
          </ul>
        ) : isNumbered ? (
          <ol style={{ margin: 0, paddingLeft: '20px' }}>
            {lines.map((line, index) => (
              <li key={index}>{line.replace(/^\d+\.\s*/, '')}</li>
            ))}
          </ol>
        ) : (
          <p style={{ whiteSpace: "pre-wrap" }}>{content}</p>
        )}
        <div style={{ fontSize: '12px', marginTop: '8px', color: message.type === 'user' ? '#cce4ff' : '#666' }}>{message.timestamp}</div>
      </div>
    );
  }, []);

  const renderDocumentNames = useCallback(() => {
    if (uploadedFileName) return uploadedFileName;
    if (selectedDocNames.length === 0) return '';
    if (selectedDocNames.length === 1) return selectedDocNames[0];
    const truncated = `${selectedDocNames[0]} + `;
    const moreText = `${selectedDocNames.length - 1} more`;
    return (
      <span style={{ position: 'relative' }}>
        {truncated}
        <span onClick={() => setIsDocListVisible(!isDocListVisible)} style={{ color: '#1a73e8', cursor: 'pointer', textDecoration: 'underline' }}>{moreText}</span>
        {isDocListVisible && (
          <div style={{ position: 'absolute', top: '100%', left: 0, backgroundColor: '#fff', border: '1px solid #ddd', borderRadius: '4px', padding: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)', zIndex: 10, whiteSpace: 'nowrap' }}>
            {selectedDocNames.map((name, index) => (
              <div key={index} style={{ marginBottom: '4px' }}>{name}</div>
            ))}
          </div>
        )}
      </span>
    );
  }, [uploadedFileName, selectedDocNames, isDocListVisible]);

  const handleTextareaChange = (e) => { setInputValue(e.target.value); const lines = e.target.value.split('\n').length; setTextareaRows(Math.min(Math.max(lines, 1), 5)); };

  const handleUpdateFolder = useCallback(async (folderId, newName, refreshFolderData) => {
    try {
      const response = await axios.put(`${API_BASE_URL}/update-folder/${folderId}`, { name: newName }); const folderResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/get-folders/`); const folderTreeResponse = await axios.post(`${API_BASE_URL}${API_VERSION1}/folder-tree/`); setFolders(folderResponse.data.folders); setFolderTree(folderTreeResponse.data.folder_tree);
      if (refreshFolderData) { await refreshFolderData(); }
      setMessages((prev) => [...prev, { type: "bot", content: `Folder updated to "${newName}" successfully!`, timestamp: new Date().toLocaleTimeString() }]);
      const currentFolder = folders.find(f => f.id === folderId);
      if (currentFolder && selectedTopic === currentFolder.name) { setSelectedTopic(newName); }
    } catch (error) { console.error("Error updating folder:", error); setMessages((prev) => [...prev, { type: "bot", content: `Error updating folder: ${error.response?.data?.detail || error.message}`, timestamp: new Date().toLocaleTimeString() }]); }
  }, [selectedTopic, folders]);

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    const allowedTypes = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    if (file && allowedTypes.includes(file.type)) { setSelectedFile(file); setIsUploadModalOpen(true); }
    else { setMessages((prev) => [...prev, { type: "bot", content: "Only PDF and DOCX files are allowed.", timestamp: new Date().toLocaleTimeString() }]); }
  };

  const getUniqueValues = (key) => { const values = new Set(tableData.map(item => item[key] || 'N/A')); return Array.from(values); };

  const getFolderName = (folderId) => { if (!folderId) return 'N/A'; const folder = folders.find(f => f.id === folderId); return folder ? folder.name : 'Unknown'; };

  const filteredTableData = tableData.filter(item => { const chunkingMethodMatch = filterChunkingMethod.size === 0 || filterChunkingMethod.has(item.chunking_method || 'N/A'); const folderMatch = filterFolder.size === 0 || filterFolder.has(getFolderName(item.folder_id)); return chunkingMethodMatch && folderMatch; });

  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentItems = filteredTableData.slice(indexOfFirstItem, indexOfLastItem);
  const totalPages = Math.ceil(filteredTableData.length / itemsPerPage);

  const paginate = (pageNumber) => setCurrentPage(pageNumber);

  const toggleFilterDropdown = (column) => { setShowFilterDropdown(showFilterDropdown === column ? null : column); };

  const renderSidebarFolder = useCallback((folderData, depth = 0) => {
    const folderName = folderData.name || 'Unnamed Menu';
    const isExpanded = expandedTopics[folderName] || false;
    const folderFiles = tableData.filter(item => item.folder_id === folderData.id && item.show_in_menu);
    return (
      <div key={folderData.id} style={{ marginLeft: `${depth * 4}px` }}>
        <div onClick={() => toggleTopic(folderName, folderData.id)} style={{ padding: '4px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', backgroundColor: selectedTopic === folderName ? '#333' : 'transparent', borderRadius: '4px', userSelect: 'none' }}>
          <div onClick={(e) => { e.stopPropagation(); setExpandedTopics((prev) => ({ ...prev, [folderName]: !isExpanded })); }} style={{ width: '16px', display: 'flex', alignItems: 'center' }}>
            {(folderData.children.length > 0 || folderFiles.length > 0) && (
              <span style={{ fontSize: '12px', transform: isExpanded ? 'rotate(90deg)' : 'none', transition: 'transform 0.2s' }}>{isExpanded ? 'v' : '>'}</span>
            )}
          </div>
          <IoFolderOutline style={{ width: '16px', height: '16px' }} />
          <span style={{ fontSize: '14px' }}>{folderName}</span>
        </div>
        {isExpanded && (
          <div style={{ marginLeft: '8px' }}>
            {folderData.children.map((child) => renderSidebarFolder(child, depth + 1))}
          </div>
        )}
      </div>
    );
  }, [expandedTopics, selectedTopic, toggleTopic, tableData]);

  const renderSidebar = () => {
    const hasFolders = Object.keys(folderTree).length > 0;
    return (
      <div style={{ padding: '8px', fontSize: '14px' }}>
        <div
          onClick={() => toggleTopic('New Chat')}
          style={{
            padding: '8px 12px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: selectedTopic === 'New Chat' ? '#333' : 'transparent',
            borderRadius: '4px',
            marginBottom: '8px'
          }}
        >
          <MessageSquarePlus size={16} />
          <span>New Chat</span>
        </div>
        {hasFolders ? (
          Object.values(folderTree).map((folderData) => renderSidebarFolder(folderData, 0))
        ) : (
          <p style={{ color: '#999', fontSize: '14px', textAlign: 'center', padding: '16px' }}>No menus available.</p>
        )}
      </div>
    );
  };

  return (
    <>
      <style>{`@keyframes scaling { 0%, 100% { transform: scale(0.2); background-color: #D3D3D3; } 40% { transform: scale(1); background-color: #A9A9A9; } 50% { transform: scale(1); background-color: #696969; }  } svg {
      width: 20px;
      height: 20px;
      transition: all 0.2s ease;
    }
    svg:hover {
      transform: scale(1.1);
    }`}</style>
      <div style={{ display: 'flex', height: '100vh', backgroundColor: '#f5f5f5' }}>
        <div style={{ backgroundColor: '#1a1a1a', width: sidebarCollapsed ? '64px' : '256px', transition: 'width 0.3s', color: 'white', overflowY: 'auto' }}>
          <div style={{ padding: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            {!sidebarCollapsed && <h2 style={{ fontWeight: 600 }}>Menu</h2>}
            <button
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              title={sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              style={{
                padding: '8px',
                borderRadius: '8px',
                backgroundColor: 'transparent',
                border: 'none',
                color: 'white',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'background-color 0.2s',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#333')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <div
                style={{
                  transform: sidebarCollapsed ? 'rotate(0deg)' : 'rotate(180deg)',
                  transition: 'transform 0.3s',
                }}
              >
                <IoChevronForward size={20} />
              </div>
            </button>
          </div>
          {!sidebarCollapsed && renderSidebar()}
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ backgroundColor: 'white', borderBottom: '1px solid #eee', padding: '16pt', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <h1 style={{ fontSize: '20px', fontWeight: '600' }}>
                {selectedTopic}
                {(uploadedFileName || selectedDocNames.length > 0) && (
                  <span style={{ fontSize: '16px', color: '#666', marginLeft: '10px' }}>({renderDocumentNames()})</span>
                )}
              </h1>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', }}>
              <select
                value={selectedModel || defaultModel || ""}
                onChange={handleModelChange}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid #ddd',
                  backgroundColor: '#fff',
                  cursor: 'pointer',
                  fontSize: '16px',                  
                }}
              >
                {Object.entries(availableModels || {}).map(([provider, models]) => (
                  <optgroup key={provider} label={provider}>
                    {models.map((model) => (
                      <option key={model} value={model}>
                        {model}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>


              <button onClick={fetchTableData} style={{ padding: '2px 16px', borderRadius: '8px', border: '1px solid #ddd', backgroundColor: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                <span style={{ fontSize: '16px', fontWeight: '500', paddingInlineEnd: '10px' }}>Recents</span>
                <div style={{ transform: isTableVisible ? 'rotate(0deg)' : 'rotate(180deg)', transition: 'transform 0.3s', paddingTop: '6px' }}><FaChevronUp /></div>
              </button>
              <button onClick={() => setIsFolderSettingsModalOpen(true)} style={{ border: 'none', backgroundColor: 'transparent', fontSize: '18px', cursor: 'pointer' }}>
                <IoSettingsOutline />
              </button>
              <button onClick={() => setIsUploadModalOpen(true)} style={{ padding: '8px 16px', backgroundColor: '#1a73e8', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}><MdOutlineFileUpload /> Upload Document</button>
            </div>
          </div>
          <UploadModal isOpen={isUploadModalOpen} onClose={() => setIsUploadModalOpen(false)} onUpload={handleFileUpload} folders={folders} folderTree={folderTree} openCreateFolderModal={() => setIsCreateFolderModalOpen(true)} />
          <CreateFolderModal isOpen={isCreateFolderModalOpen} onClose={() => setIsCreateFolderModalOpen(false)} onCreate={handleCreateFolder} folders={folders} folderTree={folderTree} />
          <FolderSettingsModal
            isOpen={isFolderSettingsModalOpen}
            onClose={() => setIsFolderSettingsModalOpen(false)}
            folderTree={folderTree}
            onUpdateFolder={handleUpdateFolder}
            onDeleteFolder={handleDeleteFolder}
            tableData={tableData}
            setFolderTree={setFolderTree}
            setTableData={setTableData}
          />
          <EditDocumentModal isOpen={isEditModalOpen} onClose={() => setIsEditModalOpen(false)} onEdit={handleEditDocument} initialData={editItem} folderTree={folderTree} setMessages={setMessages} />
          <DeleteFileConfirmModal
            isOpen={isDeleteModalOpen}
            onClose={() => setIsDeleteModalOpen(false)}
            fileName={deleteItemName}
            fileId={deleteItemId}
            onConfirm={() => {
              handleDeleteDocument(deleteItemId);
              setIsDeleteModalOpen(false);
            }}
          />
          <EditDocumentModal isOpen={isEditModalOpen} onClose={() => setIsEditModalOpen(false)} onEdit={handleEditDocument} initialData={editItem} folderTree={folderTree} setMessages={setMessages} />
          {isTableVisible && (
            <div style={{ margin: '16px', overflowX: 'auto', position: 'relative' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ border: '1px solid #ddd', padding: '8px' }}>Select</th>
                    <th style={{ border: '1px solid #ddd', padding: '8px' }}>File Name</th>
                    <th style={{ border: '1px solid #ddd', padding: '8px' }}>
                      Chunking Method
                      <span onClick={() => toggleFilterDropdown('chunking_method')} style={{ marginLeft: '4px', cursor: 'pointer' }}><LuFilter /></span>
                      {showFilterDropdown === 'chunking_method' && (
                        <FilterDropdown options={getUniqueValues('chunking_method')} selected={filterChunkingMethod} onChange={setFilterChunkingMethod} onApply={() => setCurrentPage(1)} onClose={() => setShowFilterDropdown(null)} />
                      )}
                    </th>
                    <th style={{ border: '1px solid #ddd', padding: '8px' }}>Number of Chunks</th>
                    <th style={{ border: '1px solid #ddd', padding: '8px' }}>
                      Menu
                      <span onClick={() => toggleFilterDropdown('folder')} style={{ marginLeft: '4px', cursor: 'pointer' }}><LuFilter /></span>
                      {showFilterDropdown === 'folder' && (
                        <FilterDropdown options={folders.map(f => f.name).concat('N/A')} selected={filterFolder} onChange={setFilterFolder} onApply={() => setCurrentPage(1)} onClose={() => setShowFilterDropdown(null)} />
                      )}
                    </th>
                    <th style={{ border: '1px solid #ddd', padding: '8px' }}>Date of Creation</th>
                    <th style={{ border: '1px solid #ddd', padding: '8px' }}>Show in Menu</th>
                    <th style={{ border: '1px solid #ddd', padding: '8px' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {currentItems.map((item, index) => (
                    <tr key={index}>
                      <td style={{ border: '1px solid #ddd', padding: '8px', textAlign: 'center' }}>
                        <input type="checkbox" checked={selectedDocIds.includes(item["id"])} onChange={() => handleCheckboxChange(item["id"], item["file_name"])} />
                      </td>
                      <td style={{ border: '1px solid #ddd', padding: '8px' }}>{item["file_name"]}</td>
                      <td style={{ border: '1px solid #ddd', padding: '8px' }}>{item["chunking_method"]}</td>
                      <td style={{ border: '1px solid #ddd', padding: '8px' }}>{item["number_of_chunks"]}</td>
                      <td style={{ border: '1px solid #ddd', padding: '8px' }}>{getFolderName(item["folder_id"])}</td>
                      <td style={{ border: '1px solid #ddd', padding: '8px' }}>{item["date_of_creation"]}</td>
                      <td style={{ border: '1px solid #ddd', padding: '8px' }}>{item["show_in_menu"] ? 'Yes' : 'No'}</td>
                      <td style={{ border: '1px solid #ddd', padding: '8px', textAlign: 'center' }}>
                        <div style={{ display: 'inline-flex', gap: '8px', verticalAlign: 'middle' }}>
                          <button onClick={() => { setEditItem(item); setIsEditModalOpen(true); }} style={{ padding: '6px 10px', backgroundColor: '#1a73e8', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '32px' }}><MdOutlineEdit /></button>
                          <button onClick={() => { setDeleteItemId(item.id); setDeleteItemName(item.file_name); setIsDeleteModalOpen(true); }} style={{ padding: '6px 10px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '32px' }}><IoTrashOutline /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px' }}>
                <button onClick={() => paginate(1)} disabled={currentPage === 1} style={{ padding: '8px 12px', backgroundColor: currentPage === 1 ? '#ccc' : '#1a73e8', color: 'white', border: 'none', borderRadius: '8px', cursor: currentPage === 1 ? 'not-allowed' : 'pointer', minWidth: '40px' }}>{'<<'}</button>
                <button onClick={() => paginate(currentPage - 1)} disabled={currentPage === 1} style={{ padding: '8px 12px', backgroundColor: currentPage === 1 ? '#ccc' : '#1a73e8', color: 'white', border: 'none', borderRadius: '8px', cursor: currentPage === 1 ? 'not-allowed' : 'pointer', minWidth: '40px' }}>{'<'}</button>
                <span style={{ padding: '0 12px' }}>Page {currentPage} of {totalPages}</span>
                <button onClick={() => paginate(currentPage + 1)} disabled={currentPage === totalPages} style={{ padding: '8px 12px', backgroundColor: currentPage === totalPages ? '#ccc' : '#1a73e8', color: 'white', border: 'none', borderRadius: '8px', cursor: currentPage === totalPages ? 'not-allowed' : 'pointer', minWidth: '40px' }}>{'>'}</button>
                <button onClick={() => paginate(totalPages)} disabled={currentPage === totalPages} style={{ padding: '8px 12px', backgroundColor: currentPage === totalPages ? '#ccc' : '#1a73e8', color: 'white', border: 'none', borderRadius: '8px', cursor: currentPage === totalPages ? 'not-allowed' : 'pointer', minWidth: '40px' }}>{'>>'}</button>
              </div>
              <button onClick={() => loadSelectedDocIds(selectedDocIds, selectedDocNames)} style={{ marginTop: '16px', padding: '8px 16px', backgroundColor: '#1a73e8', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer' }}>Load Selected Documents</button>
            </div>
          )}
          <div style={{ flex: 1, overflowY: 'auto', padding: '16px', position: 'relative' }}>
            {selectedTopic === 'New Chat' && !uploadedFileName && selectedDocIds.length === 0 && !isTableVisible && (
              <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', backgroundColor: 'white', borderRadius: '12px', padding: '24px', boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)', textAlign: 'center', width: '300px' }}>
                <h3 style={{ marginBottom: '20px' }}>Start a New Chat</h3>
                <button onClick={() => setIsUploadModalOpen(true)} style={{ padding: '10px 20px', backgroundColor: '#1a73e8', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', marginBottom: '12px', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}><MdOutlineFileUpload /> Upload Document</button>
                <button onClick={fetchTableData} style={{ padding: '10px 20px', backgroundColor: '#f5f5f5', color: '#1a73e8', border: '1px solid #1a73e8', borderRadius: '8px', cursor: 'pointer', width: '100%' }}>Select from Recents</button>
              </div>
            )}
            {messages.map((message, index) => (
              <div key={index} style={{ display: 'flex', justifyContent: message.type === 'user' ? 'flex-end' : 'flex-start', marginBottom: '16px' }}>{renderMessage(message)}</div>
            ))}
            {isTyping && (
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', margin: '16px 0' }}>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#D3D3D3', animation: 'scaling 1.2s ease-in-out infinite' }}></div>
                  <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#D3D3D3', animation: 'scaling 1.2s ease-in-out infinite 0.2s' }}></div>
                  <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#D3D3D3', animation: 'scaling 1.2s ease-in-out infinite 0.4s' }}></div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
          {!(
            (selectedTopic === 'New Chat' && !uploadedFileName && selectedDocIds.length === 0 && !isTableVisible) ||
            (selectedTopic === 'New Chat' && isTableVisible && selectedDocIds.length === 0 && !uploadedFileName)
          ) && (
              <div style={{ borderTop: '1px solid #eee', backgroundColor: 'white', padding: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
                  <button onClick={() => setIsUploadModalOpen(true)} style={{ padding: '8px', borderRadius: '8px', border: 'none', backgroundColor: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}><MdOutlineFileUpload /></button>
                  <div style={{ flex: 1, display: 'flex', gap: '8px' }}>
                    <div style={{ flex: 1, position: 'relative', borderRadius: '8px', border: isDragging ? '2px dashed #1a73e8' : '1px solid #ddd' }} onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }} onDragLeave={() => setIsDragging(false)} onDrop={handleDrop}>
                      <textarea
                        value={inputValue}
                        onChange={handleTextareaChange}
                        onKeyDown={handleKeyDown}
                        onKeyPress={(e) => { if (e.key === 'Enter' && !e.shiftKey && !isTyping) { e.preventDefault(); handleSend(); } }}
                        placeholder={isDragging ? 'Drop document here...' : 'Type your message '}
                        style={{ width: '100%', resize: 'none', borderRadius: '8px', border: 'none', padding: '12px', outline: 'none', backgroundColor: 'transparent' }}
                        rows={textareaRows}
                        disabled={isTyping}
                        ref={textareaRef}
                      />
                      {isDragging && (
                        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(26, 115, 232, 0.1)', borderRadius: '8px', pointerEvents: 'none' }}>
                          <span style={{ color: '#1a73e8' }}>Drop document here...</span>
                        </div>
                      )}
                    </div>
                    <button onClick={handleSend} disabled={isTyping || (!inputValue.trim() && !uploadedFileName && selectedDocIds.length === 0)} style={{ padding: '8px 16px', backgroundColor: isTyping || (!inputValue.trim() && !uploadedFileName && selectedDocIds.length === 0) ? '#ccc' : '#1a73e8', color: 'white', border: 'none', borderRadius: '8px', cursor: isTyping || (!inputValue.trim() && !uploadedFileName && selectedDocIds.length === 0) ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>Send</span>
                      <IoSend />
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'left', gap: '16px', marginBottom: '16px' }}>
                  <button
                    onClick={() => setSelectedSearchType(selectedSearchType === 'deepsearch' ? null : 'deepsearch')}
                    style={{
                      padding: '8px 16px',
                      backgroundColor: selectedSearchType === 'deepsearch' ? '#1a73e8' : '#f5f5f5',
                      color: selectedSearchType === 'deepsearch' ? 'white' : '#1a73e8',
                      border: 'none',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px'
                    }}
                  >
                    <span>Deepsearch</span>
                  </button>
                </div>
              </div>
            )}
        </div>
      </div>
    </>
  );
};

export default EnhancedChatUI;