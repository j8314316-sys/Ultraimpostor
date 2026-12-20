import React, { useState, useRef, useEffect, useMemo, useDeferredValue } from 'react';
import { X, Search, Menu, ChevronLeft, ChevronRight } from 'lucide-react';
import { ThemeConfig } from '../../types';
import { ManualSidebar } from './ManualSidebar';
import { ManualSection } from './ManualSection';
import { manualSections } from './manualData';
import { matchesSearch } from './manualSearch';
import { useDialogA11y } from '../../hooks/useDialog';
import { useDelayedUnmount } from '../../hooks/useDelayedUnmount';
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
  const progressBarRef = useRef<HTMLDivElement>(null);
  // Secciones visitadas de verdad (índice, anterior/siguiente o
  // salto desde la búsqueda): el progreso del índice sale de aquí.
  const [visitedSections, setVisitedSections] = useState<Set<string>>(
    () => new Set(['introduccion'])
  );
  const contentRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const wasSidebarOpenRef = useRef(false);
  // Sección en la que estabas antes de buscar: al limpiar se vuelve.
  const sectionBeforeSearchRef = useRef<string | null>(null);
  const searchQueryRef = useRef('');
  searchQueryRef.current = searchQuery;
  const dialogRef = useDialogA11y(isOpen, onClose);
  // Salida de 200ms (ev-exit-down) antes de desmontar: cerrar
  // cortaba en seco tras una entrada deslizante.
  const mounted = useDelayedUnmount(isOpen, 200);
  // Resultados diferidos como en Ajustes/Categorías: teclear no
  // debe montar/resaltar todas las secciones en el mismo fotograma
  // que el carácter. El campo responde al instante.
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const searching = deferredSearchQuery.trim().length > 0;

  // Índice móvil: al abrir, el foco entra en su botón de cierre;
  // al cerrar (Escape, X o elegir sección) vuelve al botón Índice.
  // Escape cierra primero el índice, no todo el manual.
  useEffect(() => {
    if (!isOpen) return;
    if (isSidebarOpen) {
      wasSidebarOpenRef.current = true;
      document.querySelector<HTMLElement>('[data-sidebar-close]')?.focus({ preventScroll: true });
      const onKey = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        // Si el foco está en otro diálogo encima del manual, ese
        // Escape es suyo, no del índice.
        const targetDialog = (e.target as HTMLElement | null)
          ?.closest?.('[role="dialog"], [role="alertdialog"]');
        if (targetDialog && targetDialog !== dialogRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        setIsSidebarOpen(false);
      };
      // Captura en window: el diálogo del manual escucha en
      // document (captura) y se registró antes; en el mismo nodo
      // stopPropagation no lo detenía y el Escape cerraba el
      // manual entero en vez de solo el índice.
      window.addEventListener('keydown', onKey, true);
      return () => window.removeEventListener('keydown', onKey, true);
    }
    if (wasSidebarOpenRef.current) {
      wasSidebarOpenRef.current = false;
      menuButtonRef.current?.focus({ preventScroll: true });
    }
  }, [isSidebarOpen, isOpen]);

  // Indice movil abierto: el resto queda inert (foco tras el overlay).
  useEffect(() => {
    const mobile = !window.matchMedia('(min-width: 1024px)').matches;
    document.querySelectorAll('[data-manual-rest]').forEach(el => {
      (el as HTMLElement & { inert?: boolean }).inert = isSidebarOpen && mobile;
    });
  }, [isSidebarOpen]);

  // Al cambiar de sección se vuelve arriba, salvo durante la
  // búsqueda (los chips saltan dentro de los resultados).
  useEffect(() => {
    setVisitedSections(prev =>
      prev.has(activeSection) ? prev : new Set([...prev, activeSection])
    );
    if (contentRef.current && !searchQueryRef.current.trim()) {
      contentRef.current.scrollTop = 0;
      if (progressBarRef.current) progressBarRef.current.style.transform = 'scaleX(0)';
    }
  }, [activeSection]);

  // Una sección coincide si todas las palabras de la búsqueda
  // aparecen en su conjunto (título, texto, subsecciones, tarjetas).
  const sectionMatches = (section: (typeof manualSections)[number]) => {
    const haystack = [
      section.title,
      section.content,
      ...section.subsections.flatMap(sub => [
        sub.title,
        sub.content,
        ...(sub.cards ?? []).flatMap(card => [
          card.title ?? '',
          ...(Array.isArray(card.content) ? card.content : [card.content]),
        ]),
        ...(sub.codeBlocks ?? []).flatMap(block => [block.title ?? '', block.content]),
      ]),
    ].join('\n');
    return matchesSearch(haystack, deferredSearchQuery);
  };

  useEffect(() => {
    if (!deferredSearchQuery.trim()) return;
    const first = manualSections.find(sectionMatches);
    if (first) setActiveSection(first.id);
    // sectionMatches depende de la consulta diferida.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deferredSearchQuery]);

  const handleSearchChange = (next: string, restorePrevious = true) => {
    if (!searchQuery.trim() && next.trim()) {
      sectionBeforeSearchRef.current = activeSection;
      // Buscar desde abajo dejaba los resultados fuera de pantalla.
      if (contentRef.current) contentRef.current.scrollTop = 0;
    }
    if (!next.trim() && sectionBeforeSearchRef.current) {
      // Elegir sección en el índice manda sobre la restauración:
      // sin esto, tocar otra sección volvía a la de antes de buscar.
      if (restorePrevious) setActiveSection(sectionBeforeSearchRef.current);
      sectionBeforeSearchRef.current = null;
    }
    setSearchQuery(next);
  };

  // Progreso escrito directo en el DOM (transform): un setState
  // por evento de scroll re-renderizaba todo el manual y la barra
  // animaba width (layout) en cada fotograma.
  const handleScroll = () => {
    if (!contentRef.current || !progressBarRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = contentRef.current;
    const progress = scrollHeight - clientHeight > 0
      ? Math.min(scrollTop / (scrollHeight - clientHeight), 1)
      : 0;
    progressBarRef.current.style.transform = `scaleX(${progress})`;
  };

  const filteredSections = useMemo(() =>
    searching
      ? manualSections.filter(sectionMatches)
      : [manualSections.find(s => s.id === activeSection) ?? manualSections[0]]
  // eslint-disable-next-line react-hooks/exhaustive-deps
  , [deferredSearchQuery, activeSection]);

  const activeIndex = manualSections.findIndex(s => s.id === activeSection);
  const prevSection = activeIndex > 0 ? manualSections[activeIndex - 1] : null;
  const nextSection = activeIndex >= 0 && activeIndex < manualSections.length - 1
    ? manualSections[activeIndex + 1]
    : null;

  const jumpToSection = (id: string) => {
    setActiveSection(id);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.getAttribute('data-motion') === 'reduced';
    document.getElementById(`manual-section-${id}`)?.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  if (!mounted) return null;

  // Limpiar desmonta el propio botón: el foco vuelve al campo de
  // búsqueda visible en vez de caer a <body>.
  const clearSearchAndFocus = (id?: string) => {
    handleSearchChange('');
    const target = id
      ? document.getElementById(id)
      : ['manual-search-mobile', 'manual-search-desktop']
          .map(candidate => document.getElementById(candidate))
          .find(el => el && el.getClientRects().length > 0);
    target?.focus({ preventScroll: true });
  };

  const searchField = (id: string, placeholder: string) => (
    <div
      className="ev-manual-search flex items-center gap-2 px-3 rounded-xl border"
      style={{ background: theme.bg, borderColor: theme.border }}
    >
      <Search size={16} style={{ color: theme.sub }} aria-hidden="true" />
      <label htmlFor={id} className="sr-only">Buscar en el manual</label>
      <input
        id={id}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        placeholder={placeholder}
        value={searchQuery}
        onChange={e => handleSearchChange(e.target.value)}
        className="bg-transparent border-none outline-none text-sm flex-1 min-w-0 min-h-[44px] placeholder:opacity-70"
        style={{ color: theme.text }}
      />
      {searchQuery && (
        <button
          type="button"
          aria-label="Limpiar búsqueda"
          onClick={() => clearSearchAndFocus(id)}
          className="ev-manual-search-clear ev-btn ev-btn-ghost min-h-[44px] px-3 border text-xs shrink-0"
          style={{ color: theme.text, borderColor: theme.border, backgroundColor: theme.cardBg }}
        >
          Limpiar
        </button>
      )}
    </div>
  );

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Manual de Entrevelo"
      aria-hidden={!isOpen || undefined}
      className={`fixed inset-0 z-[200] flex flex-col ${isOpen ? 'animate-in slide-in-from-bottom duration-300' : 'ev-exit-down'}`}
      style={{ background: theme.bg, color: theme.text }}
    >
      {/* Cabecera compacta de una fila, sólida y sin blur. El índice
          se abre con un botón etiquetado, no con una pill flotante. */}
      <div
        data-manual-rest
        className="flex items-center gap-2 px-3 sm:px-6 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))] relative"
        style={{
          borderBottom: `1px solid ${theme.border}`,
          backgroundColor: theme.cardBg,
        }}
      >
        {/* Progreso de lectura de la sección actual */}
        <div
          className="absolute bottom-0 left-0 right-0 h-[2px] pointer-events-none z-20"
          style={{ backgroundColor: withAlpha(theme.border, '30') }}
          aria-hidden="true"
        >
          <div
            ref={progressBarRef}
            className="h-full w-full origin-left"
            style={{
              transform: 'scaleX(0)',
              backgroundColor: theme.accent,
            }}
          />
        </div>

        <button
          ref={menuButtonRef}
          type="button"
          aria-label={isSidebarOpen ? 'Cerrar índice del manual' : 'Abrir índice del manual'}
          aria-expanded={isSidebarOpen}
          aria-controls="manual-sidebar"
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          className="lg:hidden min-h-[44px] px-3 flex items-center gap-2 rounded-xl border transition-all active:scale-95 shrink-0"
          style={{ color: theme.text, borderColor: theme.border, backgroundColor: theme.cardBg }}
        >
          <Menu size={18} aria-hidden="true" />
          <span className="text-sm font-extrabold">Índice</span>
        </button>

        <div className="flex items-center gap-2.5 min-w-0 flex-1 lg:flex-none">
          <div
            className="w-9 h-9 rounded-lg hidden sm:flex items-center justify-center shrink-0"
            style={{ backgroundColor: theme.accent }}
            aria-hidden="true"
          >
            <span className="font-black text-sm" style={{ color: readableOn(theme.accent) }}>E</span>
          </div>
          <h2 tabIndex={-1} data-dialog-initial className="text-base font-extrabold truncate" style={{ color: theme.text }}>
            Manual
          </h2>
        </div>

        <div className="hidden sm:block flex-1 max-w-md ml-auto">
          {searchField('manual-search-desktop', 'Buscar en el manual…')}
        </div>

        <button
          type="button" aria-label="Cerrar manual"
          onClick={onClose}
          className="w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 rounded-full flex items-center justify-center transition-all active:scale-95 border"
          style={{
            color: theme.text,
            backgroundColor: theme.cardBg,
            borderColor: theme.border
          }}
        >
          <X size={20} />
        </button>
      </div>

      {/* Buscador móvil */}
      <div
        data-manual-rest
        className="sm:hidden px-3 py-2 border-b"
        style={{ borderColor: theme.border, backgroundColor: theme.cardBg }}
      >
        {searchField('manual-search-mobile', 'Buscar en el manual…')}
      </div>

      {/* MAIN CONTENT */}
      <div className="flex flex-1 overflow-hidden relative">
        <ManualSidebar
          theme={theme}
          activeSection={activeSection}
          visitedSections={visitedSections}
          onSectionChange={id => { setActiveSection(id); handleSearchChange('', false); }}
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
        />

        {/* CONTENT AREA */}
        <div
          data-manual-rest
          ref={contentRef}
          onScroll={handleScroll}
          tabIndex={0}
          role="region"
          aria-label="Contenido del manual"
          data-scroll-region
          data-selectable-text
          className="flex-1 overflow-y-auto px-4 sm:px-8 lg:px-12 py-6 sm:py-10 scroll-smooth relative"
        >
          {searching && filteredSections.length > 0 && (
            <div className="max-w-4xl mx-auto mb-6">
              <p role="status" className="text-sm font-bold mb-2" style={{ color: theme.text }}>
                {filteredSections.length} {filteredSections.length === 1 ? 'sección' : 'secciones'}
              </p>
              <div className="flex flex-wrap gap-2">
                {filteredSections.map(section => (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => jumpToSection(section.id)}
                    className="min-h-[44px] px-3 rounded-full border text-xs font-bold transition-all active:scale-95"
                    style={{
                      color: activeSection === section.id ? theme.text : theme.sub,
                      borderColor: activeSection === section.id ? theme.accent : theme.border,
                      backgroundColor: theme.cardBg,
                    }}
                  >
                    {section.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredSections.map((section, idx) => (
            <div key={section.id} id={`manual-section-${section.id}`} className="scroll-mt-4">
              <ManualSection
                section={section}
                theme={theme}
                searchQuery={deferredSearchQuery}
                headingLevel={idx === 0 ? 1 : 2}
              />
            </div>
          ))}

          {filteredSections.length === 0 && (
            <div className="md-empty-state text-center py-16 flex flex-col items-center gap-4">
              <div className="w-16 h-16 rounded-full flex items-center justify-center" style={{ backgroundColor: theme.cardBg }}>
                <Search size={32} style={{ color: theme.sub }} aria-hidden="true" />
              </div>
              <p role="status" className="text-base font-medium break-words max-w-full" style={{ color: theme.text }}>
                Sin resultados para «{deferredSearchQuery}»
              </p>
              <button
                type="button"
                onClick={() => clearSearchAndFocus()}
                className="ev-btn ev-btn-ghost min-h-[48px] px-5 border text-sm"
                style={{ borderColor: theme.border, color: theme.text, backgroundColor: theme.cardBg }}
              >
                Limpiar búsqueda
              </button>
            </div>
          )}

          {/* Anterior / siguiente sección, en flujo al final */}
          {!searching && (prevSection || nextSection) && (
            // Etiqueta distinta de la del índice lateral: dos
            // landmarks nav con el mismo nombre no se distinguen
            // en el rotor de TalkBack.
            <nav aria-label="Anterior y siguiente sección" className="max-w-4xl mx-auto flex gap-2 mt-4">
              {prevSection && (
                <button
                  type="button"
                  onClick={() => setActiveSection(prevSection.id)}
                  className="flex-1 min-h-[56px] px-3 py-2 rounded-2xl border text-left transition-all active:scale-[0.98]"
                  style={{ borderColor: theme.border, backgroundColor: theme.cardBg, color: theme.text }}
                >
                  <span className="flex items-center gap-1 text-xs font-bold" style={{ color: theme.sub }}>
                    <ChevronLeft size={14} aria-hidden="true" /> Anterior sección
                  </span>
                  <span className="block text-sm font-extrabold break-words mt-0.5">{prevSection.title}</span>
                </button>
              )}
              {nextSection && (
                <button
                  type="button"
                  onClick={() => setActiveSection(nextSection.id)}
                  className="flex-1 min-h-[56px] px-3 py-2 rounded-2xl border text-right transition-all active:scale-[0.98]"
                  style={{ borderColor: theme.border, backgroundColor: theme.cardBg, color: theme.text }}
                >
                  <span className="flex items-center justify-end gap-1 text-xs font-bold" style={{ color: theme.sub }}>
                    Siguiente sección <ChevronRight size={14} aria-hidden="true" />
                  </span>
                  <span className="block text-sm font-extrabold break-words mt-0.5">{nextSection.title}</span>
                </button>
              )}
            </nav>
          )}

          <div
            className="max-w-4xl mx-auto mt-12 pt-6 border-t text-center pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
            style={{ borderColor: theme.border }}
          >
            <p className="ev-eyebrow" style={{ color: theme.text }}>
              Entrevelo — Todos saben la palabra. Menos uno.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
