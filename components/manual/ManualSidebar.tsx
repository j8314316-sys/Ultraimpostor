import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen, Users, Brain, Gamepad2,
  HelpCircle, FileText, ChevronRight, X,
  Library, Settings, Lightbulb, Book,
  PlayCircle, Trophy, Wrench, type LucideIcon
} from 'lucide-react';
import { ThemeConfig } from '../../types';
import { manualTheme } from './manualTheme';
import { manualSections } from './manualData';
import { withAlpha, readableAccent } from '../../utils/color';

// Icono y color por sección; la lista sale de manualData para que el
// índice nunca apunte a secciones que ya no existen.
const SECTION_ICONS: Record<string, { icon: LucideIcon; color: string }> = {
  introduccion: { icon: BookOpen, color: manualTheme.icon.intro },
  reglas: { icon: FileText, color: manualTheme.icon.rules },
  ejemplos: { icon: PlayCircle, color: manualTheme.icon.examples },
  roles: { icon: Users, color: manualTheme.icon.roles },
  modos: { icon: Gamepad2, color: manualTheme.icon.modes },
  infinitum: { icon: Brain, color: manualTheme.icon.infinitum },
  progresion: { icon: Trophy, color: manualTheme.icon.achievements },
  categorias: { icon: Library, color: manualTheme.icon.categories },
  configuracion: { icon: Settings, color: manualTheme.icon.config },
  estrategias: { icon: Lightbulb, color: manualTheme.icon.strategies },
  troubleshooting: { icon: Wrench, color: manualTheme.icon.troubleshoot },
  faq: { icon: HelpCircle, color: manualTheme.icon.faq },
  glosario: { icon: Book, color: manualTheme.icon.glossary },
};

const sections = manualSections.map(section => ({
  id: section.id,
  title: section.title,
  ...(SECTION_ICONS[section.id] ?? { icon: BookOpen, color: manualTheme.icon.intro }),
}));

interface Props {
  theme: ThemeConfig;
  activeSection: string;
  /** Secciones abiertas de verdad (lo cuenta ManualView). */
  visitedSections: Set<string>;
  onSectionChange: (id: string) => void;
  isOpen: boolean;
  onClose: () => void;
}

export const ManualSidebar: React.FC<Props> = ({
  theme,
  activeSection,
  visitedSections: visited,
  onSectionChange,
  isOpen,
  onClose
}) => {
  const handleSectionClick = (id: string) => {
    onSectionChange(id);
    onClose();
  };

  const progressPct = Math.round((visited.size / sections.length) * 100);

  // Cerrado en móvil, el índice sale del orden de tabulación y del
  // árbol de accesibilidad (inert); en escritorio siempre está visible.
  const sidebarRef = useRef<HTMLDivElement>(null);
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
  );
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const onChange = (event: MediaQueryListEvent) => setIsDesktop(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  const isHiddenOnMobile = !isOpen && !isDesktop;
  useEffect(() => {
    const el = sidebarRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (el) el.inert = isHiddenOnMobile;
  }, [isHiddenOnMobile]);

  return (
    <>
      {/* Overlay for mobile */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/80 z-40 lg:hidden animate-in fade-in"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <div
        ref={sidebarRef}
        id="manual-sidebar"
        aria-hidden={isHiddenOnMobile || undefined}
        className={`
          fixed lg:relative top-0 left-0 h-full z-50
          w-72 border-r overflow-y-auto flex flex-col
          transition-transform duration-300 ease-in-out
          ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        `}
        style={{
          backgroundColor: theme.cardBg,
          borderColor: theme.border,
        }}
      >
        {/* Fix 7: safe-area-inset-top en mobile */}
        <div
          className="lg:hidden flex items-center justify-between px-6 border-b"
          style={{
            borderColor: theme.border,
            paddingTop: 'calc(1.5rem + env(safe-area-inset-top))',
            paddingBottom: '1.5rem'
          }}
        >
          <span className="font-extrabold text-sm" style={{ color: theme.text }}>
            Índice
          </span>
          <button
            type="button" data-sidebar-close aria-label="Cerrar índice"
            onClick={onClose}
            className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-all active:scale-95 bg-white/5"
            style={{ color: theme.text }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation */}
        <nav aria-label="Secciones del manual" className="p-4 space-y-1.5 mt-4 lg:mt-6 flex-1">
          {sections.map(section => {
            const isActive = section.id === activeSection;
            const isVisited = visited.has(section.id);

            return (
              <button
                key={section.id}
                type="button"
                aria-current={isActive ? 'true' : undefined}
                onClick={() => handleSectionClick(section.id)}
                className="w-full min-h-[48px] flex items-center gap-3 px-4 py-3 rounded-xl transition-colors duration-200 active:scale-[0.98]"
                style={{
                  backgroundColor: isActive ? `${theme.accent}20` : 'transparent',
                  borderWidth: '1px',
                  borderColor: isActive ? theme.accent : 'transparent',
                  boxShadow: isActive ? `0 0 15px ${theme.accent}30` : 'none'
                }}
              >
                {/* Icon */}
                <div className="shrink-0" style={{ color: section.color }} aria-hidden="true">
                  <section.icon size={18} />
                </div>

                {/* Title */}
                <span
                  className="flex-1 text-left text-sm font-bold"
                  style={{ color: isActive ? theme.text : theme.sub }}
                >
                  {section.title}
                </span>

                {/* Fix 5: ChevronRight estático (sin) */}
                {isActive && (
                  <ChevronRight size={14} className="shrink-0" style={{ color: readableAccent(theme) }} />
                )}

                {/* Dot para secciones visitadas no activas */}
                {!isActive && isVisited && (
                  <div
                    className="w-1.5 h-1.5 rounded-full shrink-0 opacity-40"
                    style={{ backgroundColor: theme.accent }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Fix 6: Footer con progreso de lectura en lugar de atajos redundantes */}
        <div
          className="px-6 py-6 border-t"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center justify-between mb-2">
            <p className="ev-eyebrow" style={{ color: theme.text }}>
              Secciones visitadas
            </p>
            <span className="text-[10px] font-mono" style={{ color: readableAccent(theme) }}>
              {visited.size}/{sections.length}
            </span>
          </div>
          <div role="progressbar" aria-label="Secciones del manual visitadas" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct} className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: withAlpha(theme.border, '60') }}>
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${progressPct}%`,
                backgroundColor: theme.accent,
                boxShadow: `0 0 6px ${theme.accent}60`
              }}
            />
          </div>
          <p className="text-[11px] mt-1.5" style={{ color: theme.sub }}>
            {progressPct === 100 ? 'Has pasado por todas las secciones.' : `${progressPct} % de las secciones`}
          </p>
        </div>
      </div>
    </>
  );
};
