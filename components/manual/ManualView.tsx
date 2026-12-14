import React, { useState, useRef, useEffect, useMemo } from 'react';
import { X, Search, Menu } from 'lucide-react';
import { ThemeConfig } from '../../types';
import { ManualSidebar } from './ManualSidebar';
import { ManualSection } from './ManualSection';
import { manualSections } from './manualData';
import { matchesSearch } from './manualSearch';
import { useDialogA11y } from '../../hooks/useDialog';
import { withAlpha, readableOn } from '../../utils/color';

interface Props {
  theme: ThemeConfig;
  onClose: () => void;
  isOpen: boolean;
}

export const ManualView: React.FC<Props> = ({ theme, onClose, isOpen }) => {
  const [activeSection, setActiveSection] = useState('introduccion');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const contentRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const wasSidebarOpenRef = useRef(false);
  const dialogRef = useDialogA11y(isOpen, onClose);

  // Índice móvil: al abrir, el foco entra en su botón de cierre;
  // al cerrar (Escape, X o elegir sección) vuelve al botón Índice.
  // Escape cierra primero el índice, no todo el manual.
  useEffect(() => {
    if (!isOpen) return;
    if (isSidebarOpen) {
      wasSidebarOpenRef.current = true;
      document.querySelector<HTMLElement>('[data-sidebar-close]')?.focus({ preventScroll: true });
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setIsSidebarOpen(false);
        }
      };
      document.addEventListener('keydown', onKey, true);
      return () => document.removeEventListener('keydown', onKey, true);
    }
    if (wasSidebarOpenRef.current) {
      wasSidebarOpenRef.current = false;
      menuButtonRef.current?.focus({ preventScroll: true });
    }
  }, [isSidebarOpen, isOpen]);

  // Scroll to top when section changes
  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTop = 0;
      setScrollProgress(0);
    }
  }, [activeSection]);

  // Una sección coincide si la búsqueda (sin acentos) aparece en su
  // título, su texto, sus subsecciones o el contenido de sus tarjetas.
  const sectionMatches = (section: (typeof manualSections)[number]) =>
    matchesSearch(section.title, searchQuery) ||
    matchesSearch(section.content, searchQuery) ||
    section.subsections.some(
      sub =>
        matchesSearch(sub.title, searchQuery) ||
        matchesSearch(sub.content, searchQuery) ||
        (sub.cards ?? []).some(card =>
          matchesSearch(card.title ?? '', searchQuery) ||
          (Array.isArray(card.content) ? card.content : [card.content]).some(text =>
            matchesSearch(text, searchQuery)
          )
        ) ||
        (sub.codeBlocks ?? []).some(block =>
          matchesSearch(block.title ?? '', searchQuery) ||
          matchesSearch(block.content, searchQuery)
        )
    );

  useEffect(() => {
    if (!searchQuery.trim()) return;
    const first = manualSections.find(sectionMatches);
    if (first) setActiveSection(first.id);
    // sectionMatches depende de searchQuery; basta reaccionar a la búsqueda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  const handleScroll = () => {
    if (!contentRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = contentRef.current;
    const progress = scrollHeight - clientHeight > 0
      ? (scrollTop / (scrollHeight - clientHeight)) * 100
      : 0;
    setScrollProgress(Math.min(progress, 100));
  };

  const filteredSections = useMemo(() =>
    searchQuery.trim()
      ? manualSections.filter(sectionMatches)
      : [manualSections.find(s => s.id === activeSection) ?? manualSections[0]]
  // eslint-disable-next-line react-hooks/exhaustive-deps
  , [searchQuery, activeSection]);

  // Fix 2: quickNavItems derivado de manualSections, no hardcoded
  const quickNavItems = useMemo(() => {
    const preferred = ['introduccion', 'roles', 'modos', 'faq'];
    const available = manualSections.map(s => s.id);
    return preferred.filter(id => available.includes(id));
  }, []);

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Manual de Entrevelo"
      className="fixed inset-0 z-[200] flex flex-col animate-in slide-in-from-bottom duration-500"
      style={{ background: theme.bg, color: theme.text }}
    >
      {/* HEADER */}
      <div
        className="flex items-center justify-between px-4 sm:px-6 py-4 pt-[calc(1rem+env(safe-area-inset-top))] relative"
        style={{
          borderBottom: `1px solid ${theme.border}`,
          backgroundColor: withAlpha(theme.cardBg, 'F5'),
          backdropFilter: 'blur(20px)',
          boxShadow: `0 4px 20px -5px rgba(0,0,0,0.1)`
        }}
      >
        {/* Fix 4: progress bar fuera del header overflow para que no se recorte en iOS */}
        <div
          className="absolute bottom-0 left-0 right-0 h-[2px] pointer-events-none z-20"
          style={{ backgroundColor: withAlpha(theme.border, '30') }}
        >
          <div
            className="h-full transition-all duration-100 ease-out"
            style={{
              width: `${scrollProgress}%`,
              backgroundColor: theme.accent,
              boxShadow: `0 0 8px ${theme.accent}`
            }}
          />
        </div>

        {/* Mobile Menu Toggle */}
        <button
          ref={menuButtonRef}
          type="button"
          aria-label={isSidebarOpen ? 'Cerrar índice del manual' : 'Abrir índice del manual'}
          aria-expanded={isSidebarOpen}
          aria-controls="manual-sidebar"
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          className="lg:hidden w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-all active:scale-95 bg-white/5"
          style={{ color: theme.text }}
        >
          <Menu size={20} />
        </button>

        {/* Title */}
        <div className="flex items-center gap-3 flex-1 justify-center lg:justify-start lg:pl-4">
          <div
            className="w-11 h-11 rounded-lg flex items-center justify-center shadow-lg"
            style={{ backgroundColor: theme.accent }}
          >
            <span className="font-black text-sm" aria-hidden="true" style={{ color: readableOn(theme.accent) }}>E</span>
          </div>
          <h1
            className="hidden sm:block text-xl font-black uppercase tracking-wider"
            style={{ color: theme.text }}
          >
            Manual Entrevelo
          </h1>
        </div>

        {/* Desktop Search */}
        <div
          className="hidden sm:flex items-center gap-2 px-4 py-2 rounded-lg border mr-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.1)', borderColor: theme.border }}
        >
          <Search size={16} style={{ color: theme.sub }} aria-hidden="true" />
          <label htmlFor="manual-search-desktop" className="sr-only">Buscar en el manual</label>
          <input
            id="manual-search-desktop"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Buscar..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="bg-transparent border-none outline-none text-sm w-32 sm:w-48 min-h-[44px] placeholder:opacity-50"
            style={{ color: theme.text }}
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Limpiar búsqueda"
              onClick={() => setSearchQuery('')}
              className="ml-1 min-h-[44px] px-3 rounded-full border text-[10px] font-black uppercase tracking-wider flex items-center justify-center active:scale-95 transition-transform"
              style={{ color: theme.text, borderColor: theme.border, backgroundColor: theme.cardBg }}
            >
              Limpiar
            </button>
          )}
        </div>

        {/* Close Button */}
        <button
          type="button" aria-label="Cerrar manual"
          onClick={onClose}
          className="w-11 h-11 rounded-full flex items-center justify-center transition-all active:scale-95 hover:bg-white/10 border"
          style={{
            color: theme.text,
            backgroundColor: theme.cardBg,
            borderColor: theme.border
          }}
        >
          <X size={20} />
        </button>
      </div>

      {/* Mobile Search */}
      <div
        className="sm:hidden px-4 py-3 border-b"
        style={{ borderColor: theme.border, backgroundColor: theme.cardBg }}
      >
        <div
          className="flex items-center gap-2 px-4 py-2 rounded-lg border"
          style={{ backgroundColor: 'rgba(0,0,0,0.1)', borderColor: theme.border }}
        >
          <Search size={16} style={{ color: theme.sub }} aria-hidden="true" />
          <label htmlFor="manual-search-mobile" className="sr-only">Buscar en el manual</label>
          <input
            id="manual-search-mobile"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Buscar en el manual..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="bg-transparent border-none outline-none text-sm flex-1 min-h-[44px] placeholder:opacity-50"
            style={{ color: theme.text }}
          />
          {searchQuery && (
            <button type="button" aria-label="Limpiar búsqueda" onClick={() => setSearchQuery('')} className="min-h-[44px] px-3 rounded-full border text-[10px] font-black uppercase tracking-wider flex items-center justify-center active:scale-95 transition-transform" style={{ color: theme.text, borderColor: theme.border, backgroundColor: theme.cardBg }}>
              Limpiar
            </button>
          )}
        </div>
      </div>

      {/* MAIN CONTENT */}
      <div className="flex flex-1 overflow-hidden relative">
        <ManualSidebar
          theme={theme}
          activeSection={activeSection}
          onSectionChange={id => { setActiveSection(id); setSearchQuery(''); }}
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
        />

        {/* CONTENT AREA */}
        <div
          ref={contentRef}
          onScroll={handleScroll}
          tabIndex={0}
          role="region"
          aria-label="Contenido del manual"
          data-scroll-region
          data-selectable-text
          className="flex-1 overflow-y-auto px-4 sm:px-8 lg:px-12 py-8 sm:py-10 scroll-smooth relative"
        >
          {filteredSections.map((section, idx) => (
            <ManualSection
              key={section.id}
              section={section}
              theme={theme}
              searchQuery={searchQuery}
              // Fix 10: solo el primer resultado usa h1, el resto h2
              headingLevel={idx === 0 ? 1 : 2}
            />
          ))}

          {filteredSections.length === 0 && (
            <div className="text-center py-20 flex flex-col items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center">
                <Search size={32} className="opacity-30" style={{ color: theme.text }} />
              </div>
              <p role="status" className="text-lg opacity-70 font-medium break-words max-w-full" style={{ color: theme.text }}>
                No se encontraron resultados para &ldquo;{searchQuery}&rdquo;
              </p>
              <button
                onClick={() => setSearchQuery('')}
                className="text-xs font-bold px-4 py-2 rounded-full border hover:bg-white/5 transition-colors"
                style={{ borderColor: theme.border, color: theme.sub }}
              >
                Limpiar búsqueda
              </button>
            </div>
          )}

          {/* Fix 3: version footer sincronizada */}
          <div
            className="mt-16 pt-8 border-t text-center pb-[calc(6rem+env(safe-area-inset-bottom))]"
            style={{ borderColor: theme.border }}
          >
            <p className="text-[10px] font-mono opacity-30 uppercase tracking-widest" style={{ color: theme.text }}>
              Entrevelo — Todos saben la palabra. Menos uno.
            </p>
          </div>
        </div>

        {/* FLOATING NAVIGATION PILL — Fix 2: derivado de manualSections */}
        {!searchQuery && (
          <div className="absolute bottom-[calc(2rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 animate-in slide-in-from-bottom-4 duration-500 max-w-[calc(100vw-1rem)]">
            <div
              className="flex items-center gap-1 p-1.5 rounded-full backdrop-blur-xl border shadow-2xl"
              style={{ backgroundColor: withAlpha(theme.cardBg, 'E6'), borderColor: theme.border }}
            >
              {quickNavItems.map(id => {
                const section = manualSections.find(s => s.id === id);
                const label = id === 'introduccion' ? 'Intro' : (section?.title.split(' ')[0] ?? id);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={activeSection === id}
                    onClick={() => setActiveSection(id)}
                    className={`min-h-[44px] px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider transition-all duration-300 ${
                      activeSection === id ? 'shadow-sm scale-105' : ''
                    }`}
                    style={{
                      color: activeSection === id ? theme.text : theme.sub,
                      backgroundColor: activeSection === id ? theme.border : 'transparent',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
