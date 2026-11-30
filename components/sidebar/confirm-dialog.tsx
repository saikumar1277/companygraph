"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
}

interface ConfirmDialogProps {
  request: ConfirmRequest | null;
  onClose: () => void;
}

export function ConfirmDialog({ request, onClose }: ConfirmDialogProps) {
  return (
    <AlertDialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent className="border border-white/8 bg-[#1c1d21] ring-0">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-zinc-100">{request?.title}</AlertDialogTitle>
          <AlertDialogDescription className="text-zinc-400">{request?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="border-white/6 bg-white/2">
          <AlertDialogCancel size="sm">Cancel</AlertDialogCancel>
          <AlertDialogAction
            size="sm"
            variant="destructive"
            autoFocus
            onClick={async () => {
              const r = request;
              onClose();
              await r?.onConfirm();
            }}
          >
            {request?.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
