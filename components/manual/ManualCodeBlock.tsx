


import React, { useEffect, useRef, useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { ThemeConfig } from '../../types';

export interface CodeBlockData {
    language?: string;
    title?: string;
    content: string;
}

interface Props {
  code: CodeBlockData;
  theme: ThemeConfig;
}

export const ManualCodeBlock: React.FC<Props> = ({ code, theme }) => {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const timeoutRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code.content);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => {
      setCopied(false);
      setCopyFailed(false);
    }, 2000);
  };

  return (
    <div className="mb-6 rounded-xl overflow-hidden border" style={{ borderColor: theme.border }}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b"
        style={{
          backgroundColor: theme.cardBg,
          borderColor: theme.border,
        }}>
        <span className="text-[10px] font-bold uppercase tracking-wider"
          style={{ color: theme.sub }}>
          {code.title || code.language || 'Ejemplo'}
        </span>
        <button
          type="button"
          aria-label={copied ? 'Copiado' : copyFailed ? 'No se pudo copiar' : 'Copiar ejemplo'}
          onClick={handleCopy}
          className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-all hover:bg-white/10 active:scale-95"
          style={{ color: theme.text }}
        >
          {copied ? <Check size={14} className="text-green-400" /> : <Copy size={14} />}
        </button>
      </div>

      {/* Code Content */}
      <div className="p-4 overflow-x-auto"
        style={{
          backgroundColor: 'rgba(0,0,0,0.3)',
        }}>
        <pre className="text-xs sm:text-sm font-mono leading-relaxed whitespace-pre-wrap"
          style={{ color: theme.text, fontFamily: "'JetBrains Mono', monospace" }}>
          {code.content}
        </pre>
      </div>
    </div>
  );
};