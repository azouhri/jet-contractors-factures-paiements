import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Loader2, Download, X } from 'lucide-react';

interface PDFViewerDialogProps {
  isOpen: boolean;
  onClose: () => void;
  pdfUrl: string | null;
  pdfTitle: string;
  onDownload?: () => void;
}

const PDFViewerDialog: React.FC<PDFViewerDialogProps> = ({
  isOpen,
  onClose,
  pdfUrl,
  pdfTitle,
  onDownload,
}) => {
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Reset loading state when PDF URL changes
    if (pdfUrl) {
      setIsLoading(true);
    }
  }, [pdfUrl]);

  const handleDownload = () => {
    if (pdfUrl && onDownload) {
      onDownload();
    } else if (pdfUrl) {
      // Default download behavior if no custom handler provided
      const a = document.createElement('a');
      a.href = pdfUrl;
      a.download = pdfTitle || 'document.pdf';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  const handleIframeLoad = () => {
    setIsLoading(false);
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[95vw] md:max-w-[90vw] lg:max-w-[85vw] max-h-[90vh] w-full h-[90vh] flex flex-col p-6">
        <DialogHeader className="flex flex-row items-center justify-between mb-2">
          <DialogTitle>{pdfTitle}</DialogTitle>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={handleDownload}
              disabled={!pdfUrl}
              title="Download PDF">
              <Download className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={onClose}
              title="Close">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </DialogHeader>

        <div className="relative flex-1 h-full min-h-[75vh] border rounded-md overflow-hidden">
          {isLoading && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/80 z-10">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          )}

          {pdfUrl ? (
            <iframe
              src={pdfUrl}
              className="w-full h-full absolute inset-0"
              onLoad={handleIframeLoad}
              title={pdfTitle}
            />
          ) : (
            <div className="flex items-center justify-center h-full">
              <p>No PDF to display</p>
            </div>
          )}
        </div>

        <DialogFooter className="mt-2">
          <p className="text-sm text-muted-foreground">
            {pdfUrl ? 'PDF loaded successfully' : 'Waiting for PDF...'}
          </p>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default PDFViewerDialog;
