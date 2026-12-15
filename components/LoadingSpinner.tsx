import React from 'react';
import { ThemeConfig } from '../types';

interface Props {
    theme: ThemeConfig;
    /** En pestañas inline: ocupa su hueco en vez de cubrir la pantalla. */
    inline?: boolean;
}

export const LoadingSpinner: React.FC<Props> = ({ theme, inline = false }) => {
    return (
        <div role="status" aria-label="Cargando" className={inline
            ? "flex items-center justify-center w-full py-16 pointer-events-none"
            : "flex items-center justify-center h-full w-full absolute inset-0 z-0 pointer-events-none"}>
            <div className="relative flex flex-col items-center gap-3">
                <div 
                    className="w-12 h-12 border-4 rounded-full animate-spin"
                    style={{ 
                        borderColor: `${theme.accent}30`, 
                        borderTopColor: theme.accent 
                    }} 
                />
                <span className="text-xs font-bold" style={{ color: theme.sub }}>Cargando…</span>
            </div>
        </div>
    );
};