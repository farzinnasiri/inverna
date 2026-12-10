import { Alert } from 'react-native'

/**
 * Asks before something that can't be undone, in iOS's own alert: the
 * question, a line under it, Cancel, and the action in red.
 */
export function confirmDestructive({ title, message, action, cancel, onConfirm }: { title: string; message: string; action: string; cancel: string; onConfirm: () => void }): void {
  Alert.alert(title, message, [
    { text: cancel, style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ])
}
