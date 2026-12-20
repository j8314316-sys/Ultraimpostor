import React, { useId, useState } from 'react';
import { ThemeConfig } from '../../types';
import { ManualCard } from './ManualCard';
import { ManualCodeBlock } from './ManualCodeBlock';
import { ManualSection as ManualSectionType, ManualArt, manualArtBySection, manualArtBySubsection } from './manualData';
import { loadManualArt } from './manualArtLoaders';
import { ChevronDown } from 'lucide-react';
import { HighlightedText } from './manualSearch';

const ManualArtwork: React.FC<{
  art: ManualArt;
  theme: ThemeConfig;
  /** false = aún no toca importarla (subsección cerrada). */
  enabled?: boolean;
}> = ({ art, theme, enabled = true }) => {
  // La escena se importa solo cuando puede verse: su subsección
  // abierta y el marco cerca de pantalla. Antes el panel cerrado
  // (hidden pero montado) importaba igual, y buscar en el manual
  // montaba todas las secciones e importaba las 16 escenas
  // (~727 KB de fuente) aunque solo se mirara la primera. El
  // marco reserva el mismo hueco para que nada salte al llegar.
  const [src, setSrc] = useState<string | null>(null);
  const [near, setNear] = useState(false);
  const figureRef = React.useRef<HTMLElement | null>(null);
  React.useEffect(() => {
    if (!enabled || near) return;
    const el = figureRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setNear(true);
        observer.disconnect();
      }
    }, { rootMargin: '600px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [enabled, near]);
  React.useEffect(() => {
    if (!enabled || !near) return;
    let alive = true;
    loadManualArt(art.name)
      .then(loaded => { if (alive) setSrc(loaded); })
      .catch(() => { /* sin imagen, el marco y el alt quedan */ });
    return () => { alive = false; };
  }, [art.name, enabled, near]);

  return (
    <figure
      ref={figureRef}
      className={`overflow-hidden rounded-2xl border mb-6 ${art.format !== 'wide' ? 'max-w-sm mx-auto w-full' : ''}`}
      style={{ borderColor: theme.border, backgroundColor: theme.cardBg }}
    >
      {src ? (
        <img
          src={src}
          alt={art.alt}
          loading="lazy"
          decoding="async"
          className={`w-full object-cover ${art.format === 'wide' ? 'aspect-video' : art.format === 'portrait' ? 'aspect-[3/4] max-h-[520px]' : 'aspect-square'}`}
        />
      ) : (
        <div
          role="img"
          aria-label={art.alt}
          className={`w-full ${art.format === 'wide' ? 'aspect-video' : art.format === 'portrait' ? 'aspect-[3/4] max-h-[520px]' : 'aspect-square'}`}
        />
      )}
    </figure>
  );
};

interface Props {
  section: ManualSectionType;
  theme: ThemeConfig;
  searchQuery?: string;
  // Fix 10: nivel de heading configurable para evitar múltiples h1
  headingLevel?: 1 | 2;
}

export const ManualSection: React.FC<Props> = ({ section, theme, searchQuery, headingLevel = 1 }) => {
  // Fix 8: estado React en lugar de <details> nativo para transiciones animadas
  const [openSubsections, setOpenSubsections] = useState<Record<number, boolean>>(
    // Auto-abrir todo si hay búsqueda activa
    () => searchQuery ? Object.fromEntries(section.subsections.map((_, i) => [i, true])) : {}
  );

  // Abrir todos cuando llega una búsqueda
  React.useEffect(() => {
    if (searchQuery) {
      setOpenSubsections(Object.fromEntries(section.subsections.map((_, i) => [i, true])));
    }
  }, [searchQuery, section.subsections]);

  const baseId = useId();
  const toggleSubsection = (idx: number) => {
    setOpenSubsections(prev => ({ ...prev, [idx]: !prev[idx] }));
  };

  // Resaltado sin acentos (buscar «oraculo» marca «Oráculo»).
  const highlightText = (text: string): React.ReactNode => (
    <HighlightedText text={text} query={searchQuery} />
  );

  // Fix 10: componente de título dinámico según headingLevel
  const SectionTitle = headingLevel === 1 ? 'h1' : 'h2';

  return (
    <div className="max-w-4xl mx-auto animate-in fade-in slide-in-from-bottom duration-500 mb-12">
      {/* Fix 10: título con nivel correcto */}
      <SectionTitle
        className="text-3xl sm:text-4xl md:text-5xl font-extrabold mb-6 sm:mb-8 leading-[1.2] pt-2 tracking-tight break-words"
        style={{ color: theme.text }}
      >
        {highlightText(section.title)}
      </SectionTitle>

      {manualArtBySection[section.id] && (
        <ManualArtwork art={manualArtBySection[section.id]} theme={theme} />
      )}

      {/* Main Content */}
      <div className="prose prose-invert max-w-none mb-10">
        <p className="text-sm sm:text-base leading-relaxed whitespace-pre-line" style={{ color: theme.text }}>
          {highlightText(section.content)}
        </p>
      </div>

      {/* Fix 8: Subsecciones con estado React, transición CSS animada */}
      <div className="space-y-3">
        {section.subsections?.map((subsection, idx) => {
          const isOpen = !!openSubsections[idx];
          return (
            <div
              key={idx}
              className="rounded-xl border overflow-hidden transition-all duration-200"
              style={{
                borderColor: isOpen ? `${theme.accent}40` : theme.border,
                backgroundColor: theme.cardBg
              }}
            >
              {/* Header del acordeón: h3 envuelve al botón (rotor
                  de encabezados sin anidar título en botón). */}
              <h3 className="m-0">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`${baseId}-panel-${idx}`}
                onClick={() => toggleSubsection(idx)}
                className="w-full min-h-[52px] flex items-center justify-between gap-3 p-4 sm:p-5 text-left transition-colors"
              >
                <span
                  className="text-base sm:text-lg font-extrabold flex items-center gap-3 break-words"
                  style={{ color: theme.text }}
                >
                  {highlightText(subsection.title)}
                </span>
                <ChevronDown
                  size={18}
                  style={{
                    color: theme.sub,
                    transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                    transition: 'transform 0.3s cubic-bezier(0.4,0,0.2,1)',
                    flexShrink: 0
                  }}
                />
              </button>
              </h3>

              {/* Contenido animado */}
              <div
                id={`${baseId}-panel-${idx}`}
                hidden={!isOpen}
                style={{
                  // Sin tope de alto: con fuente grande las
                  // subsecciones largas se recortaban sin scroll.
                  transition: 'opacity 0.3s ease',
                  opacity: isOpen ? 1 : 0
                }}
              >
                <div className="px-4 sm:px-5 pb-6 pt-1">
                  {manualArtBySubsection[`${section.id}:${subsection.title}`] && (
                    <ManualArtwork art={manualArtBySubsection[`${section.id}:${subsection.title}`]} theme={theme} enabled={isOpen} />
                  )}
                  <p
                    className="text-sm sm:text-base leading-relaxed mb-6 whitespace-pre-line"
                    style={{ color: theme.text }}
                  >
                    {highlightText(subsection.content)}
                  </p>

                  {subsection.cards?.map((card, cardIdx) => (
                    <ManualCard key={cardIdx} card={card} theme={theme} searchQuery={searchQuery} />
                  ))}

                  {subsection.codeBlocks?.map((code, codeIdx) => (
                    <ManualCodeBlock key={codeIdx} code={code} theme={theme} />
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
