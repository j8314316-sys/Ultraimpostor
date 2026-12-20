/**
 * Descarga de un Blob como archivo. La URL de objeto se revoca con
 * retraso: revocarla en el mismo tick que el clic puede cancelar
 * la descarga en algunos navegadores (Safari) antes de que la
 * recojan, y la exportación «descargada» nunca llegaba.
 */
export const downloadBlob = (blob: Blob, filename: string): void => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
};
