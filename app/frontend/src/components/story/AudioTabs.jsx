import React from "react";

function RecordIcon() {
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="11" y="2.8" width="10" height="17" rx="5" fill="var(--tab-fill, none)" />
      <path d="M6.8 15a9.2 9.2 0 0 0 18.4 0M16 24.2v5M11.8 29.2h8.4" />
      <path d="M2.5 11v6m4-9v3m23 0v6m-4-9v3" strokeWidth="2" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path fill="var(--tab-fill, none)" d="M9 26.5A7.3 7.3 0 0 1 7.3 12a9.4 9.4 0 0 1 18.3 1.3A6.7 6.7 0 0 1 24 26.5Z" />
      <path stroke="var(--tab-arrow, currentColor)" d="M16 22V11.8m-4.3 4.3 4.3-4.3 4.3 4.3" />
    </svg>
  );
}

const modes = [
  { id: "record", label: "现场录音", Icon: RecordIcon },
  { id: "upload", label: "上传音频", Icon: UploadIcon }
];

export default function AudioTabs({ mode, disabled, onChange }) {
  function navigate(event) {
    const { key, currentTarget } = event;
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
    event.preventDefault();
    const tabs = currentTarget.children;
    const index = key === "Home" ? 0 : key === "End" ? 1 : mode === "record" ? 1 : 0;
    tabs[index].focus();
    tabs[index].click();
  }

  return (
    <div className="audio-tabs" role="tablist" aria-label="音频提交方式" onKeyDown={navigate}>
      {modes.map(({ id, label, Icon }) => (
        <button
          type="button"
          key={id}
          role="tab"
          id={`tab-${id}`}
          aria-controls={`panel-${id}`}
          aria-selected={mode === id}
          tabIndex={mode === id ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(id)}
        >
          <Icon />
          {label}
        </button>
      ))}
    </div>
  );
}
