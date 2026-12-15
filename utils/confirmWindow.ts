/**
 * Ventana de las confirmaciones de doble toque («pulsa otra vez
 * para…»): abandonar ronda, borrar, apagar un ajuste delicado.
 *
 * 30 s, no 10: con TalkBack hay que oír la etiqueta nueva y volver
 * al botón, y con texto grande o motricidad reducida el segundo
 * toque tarda; a los 10 s la confirmación caducaba a mitad y el
 * siguiente toque volvía a armarla en bucle. Sigue caducando: un
 * botón destructivo armado no debe quedarse esperando para
 * siempre a un toque accidental. Único valor para todas.
 */
export const CONFIRM_WINDOW_MS = 30000;
