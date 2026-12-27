import { useRef, useState } from "react";
import { CheckCircle2, FileText, Trash2, UploadCloud } from "lucide-react";

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ["pdf", "doc", "docx"];

function getExtension(fileName) {
  return fileName.split(".").pop()?.toLowerCase() ?? "";
}

function formatFileSize(size) {
  return size < 1024 * 1024 ? `${(size / 1024).toFixed(0)} KB` : `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ResumeUpload({ file, onFileChange, error, onErrorChange }) {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  function clearInput() {
    if (inputRef.current) inputRef.current.value = "";
  }

  function validateAndSelect(candidate) {
    if (!candidate) return;
    const extension = getExtension(candidate.name);
    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      onFileChange(null);
      onErrorChange("Choose a PDF, DOC, or DOCX file.");
      clearInput();
      return;
    }
    if (candidate.size > MAX_FILE_SIZE) {
      onFileChange(null);
      onErrorChange("This file is larger than 5 MB. Choose a smaller file.");
      clearInput();
      return;
    }
    onErrorChange("");
    onFileChange(candidate);
    clearInput();
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    validateAndSelect(event.dataTransfer.files?.[0]);
  }

  function removeFile() {
    onFileChange(null);
    onErrorChange("");
    clearInput();
  }

  return (
    <section className="details-card upload-card" aria-labelledby="upload-title">
      <div className="details-card-heading">
        <h2 id="upload-title">Upload Resume <span className="required-mark" aria-label="required">*</span></h2>
        <span className="field-required">Required</span>
      </div>

      {!file ? (
        <div
          className={`upload-dropzone${isDragging ? " is-dragging" : ""}${error ? " has-error" : ""}`}
          onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setIsDragging(false); }}
          onDrop={handleDrop}
        >
          <input
            ref={inputRef}
            id="resume-file"
            className="visually-hidden-input"
            type="file"
            accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            aria-describedby="upload-help upload-error"
            onChange={(event) => validateAndSelect(event.target.files?.[0])}
          />
          <UploadCloud className="upload-cloud-icon" size={42} strokeWidth={1.8} aria-hidden="true" />
          <label className="upload-prompt" htmlFor="resume-file">
            <span>Drag &amp; drop your resume here</span>
            <span>or <span className="browse-link">click to browse</span></span>
          </label>
          <p className="upload-formats" id="upload-help"><span>PDF</span><span>DOC</span><span>DOCX</span><span>Max 5 MB</span></p>
        </div>
      ) : (
        <div className="uploaded-file" aria-live="polite">
          <span className={`file-type-icon file-${getExtension(file.name)}`}><FileText size={26} aria-hidden="true" /><small>{getExtension(file.name).toUpperCase()}</small></span>
          <span className="uploaded-file-info">
            <strong title={file.name}>{file.name}</strong>
            <span>{getExtension(file.name).toUpperCase()} · {formatFileSize(file.size)}</span>
          </span>
          <CheckCircle2 className="upload-success-icon" size={24} aria-label="File ready" />
          <button className="remove-file-button" type="button" onClick={removeFile} aria-label={`Remove ${file.name}`} title="Remove file"><Trash2 size={19} /></button>
          <button className="replace-file-button" type="button" onClick={() => inputRef.current?.click()}>Replace</button>
          <input
            ref={inputRef}
            id="resume-file-replace"
            className="visually-hidden-input"
            type="file"
            accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            aria-label="Replace resume file"
            onChange={(event) => validateAndSelect(event.target.files?.[0])}
          />
        </div>
      )}
      <p className={`field-error${error ? " visible" : ""}`} id="upload-error" role="alert">{error}</p>
      <p className="upload-privacy"><span className="privacy-dot" />Your resume is sent securely for analysis and is not permanently stored.</p>
    </section>
  );
}
