import React from 'react';
import { Check, X, AlertTriangle, Info, Zap } from 'lucide-react';
import { ThemeConfig } from '../../types';
import { HighlightedText } from './manualSearch';

export interface CardData {
  type: 'success' | 'warning' | 'danger' | 'info' | 'highlight';
  title?: string;
  content: string | string[];
  icon?: React.ReactNode;
}

interface Props {
  card: CardData;
  theme: ThemeConfig;
  searchQuery?: string;
}

// El color de tipo tiñe fondo, borde e icono; el título va en el
// color de texto del tema (en temas claros el color de icono como
// texto caía bajo AA). Sin tilt 3D ni blur: es una tarjeta de
// lectura, no un juguete, y el blur calentaba el móvil.
const cardStyles = {
  success: {
    bg: 'rgba(16, 185, 129, 0.1)',
    border: 'rgba(16, 185, 129, 0.3)',
    icon: <Check size={20} />,
    iconColor: '#10B981',
  },
  warning: {
    bg: 'rgba(245, 158, 11, 0.1)',
    border: 'rgba(245, 158, 11, 0.3)',
    icon: <AlertTriangle size={20} />,
    iconColor: '#F59E0B',
  },
  danger: {
    bg: 'rgba(239, 68, 68, 0.1)',
    border: 'rgba(239, 68, 68, 0.3)',
    icon: <X size={20} />,
    iconColor: '#EF4444',
  },
  info: {
    bg: 'rgba(59, 130, 246, 0.1)',
    border: 'rgba(59, 130, 246, 0.3)',
    icon: <Info size={20} />,
    iconColor: '#3B82F6',
  },
  highlight: {
    bg: 'rgba(139, 92, 246, 0.1)',
    border: 'rgba(139, 92, 246, 0.3)',
    icon: <Zap size={20} />,
    iconColor: '#8B5CF6',
  },
};

export const ManualCard: React.FC<Props> = ({ card, theme, searchQuery }) => {
  const style = cardStyles[card.type];
  const content = Array.isArray(card.content) ? card.content : [card.content];

  return (
    <div
      className="mb-6 p-5 rounded-[20px] border"
      style={{
        backgroundColor: style.bg,
        borderColor: style.border,
      }}
    >
      <div className="flex items-start gap-3">
        <div className="shrink-0 mt-0.5" style={{ color: style.iconColor }} aria-hidden="true">
          {card.icon || style.icon}
        </div>

        <div className="flex-1 min-w-0">
          {card.title && (
            <p
              className="font-bold text-sm sm:text-base mb-2 whitespace-pre-line break-words"
              style={{ color: theme.text }}
            >
              <HighlightedText text={card.title} query={searchQuery} />
            </p>
          )}

          <div className="space-y-1">
            {content.map((text, idx) => (
              <p
                key={idx}
                className="text-xs sm:text-sm leading-relaxed whitespace-pre-line break-words"
                style={{ color: theme.text }}
              >
                <HighlightedText text={text} query={searchQuery} />
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
