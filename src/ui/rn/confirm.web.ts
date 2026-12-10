/** The web build (for looking at screens): the browser's own confirm, since React Native Web's Alert does nothing. */
export function confirmDestructive({ title, message, onConfirm }: { title: string; message: string; action: string; cancel: string; onConfirm: () => void }): void {
  if (window.confirm(`${title}\n\n${message}`)) onConfirm()
}
