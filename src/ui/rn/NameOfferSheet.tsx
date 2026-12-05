import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Text, TextInput } from '@/ui/rn/Text'
import { UserRound } from 'lucide-react-native'
import { feel } from '@/ui/feel'
import { nameOffer as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useNav } from '@/ui/state/nav'
import { useSettings } from '@/ui/state/settings'
import { Button, Sheet } from './controls'
import { GlassSurface } from './Glass'

/**
 * "What should I call you?", asked on a later visit instead of during
 * onboarding (core/nameOffer decides when). "Not now" or closing it counts as
 * a no: it waits a few days, then a month, then stops. Settings has the field.
 */
export function NameOfferSheet() {
  const { color } = useTokenColors()
  const open = useNav((s) => s.nameOffer)
  const setOpen = useNav((s) => s.setNameOffer)
  const [name, setName] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  // The thank-you's pause and the reset after closing: cleared if the sheet goes first.
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const later = (ms: number, run: () => void) => {
    timers.current.push(setTimeout(run, ms))
  }

  const close = (declined: boolean) => {
    if (declined && saved === null) {
      const st = useSettings.getState()
      st.set({ nameOfferDeclines: st.nameOfferDeclines + 1 })
    }
    timers.current.forEach(clearTimeout)
    timers.current = []
    setOpen(false)
    later(300, () => {
      setName('')
      setSaved(null)
    })
  }

  const save = () => {
    const first = name.trim()
    if (!first) return
    feel('commit')
    useSettings.getState().set({ userName: first.slice(0, 24) })
    setSaved(first)
    later(1400, () => close(false))
  }

  return (
    <Sheet open={open} onClose={() => close(true)} label={copy.title}>
      <View style={[styles.icon, { backgroundColor: color.accentWash }]}>
        <UserRound size={20} strokeWidth={1.7} color={color.accent} />
      </View>
      <Text style={[styles.title, { color: color.ink }]}>{saved ? copy.done(saved) : copy.title}</Text>
      {saved ? null : (
        <>
          <Text style={[styles.body, { color: color.ink2 }]}>{copy.body}</Text>
          <GlassSurface variant="card" radius={16} style={styles.inputWrap}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={copy.placeholder}
              placeholderTextColor={color.ink3}
              autoCapitalize="words"
              autoCorrect={false}
              autoComplete="given-name"
              textContentType="givenName"
              returnKeyType="done"
              maxLength={24}
              onSubmitEditing={save}
              style={[styles.input, { color: color.ink }]}
              accessibilityLabel={copy.placeholder}
            />
          </GlassSurface>
          <View style={styles.actions}>
            <Button variant="primary" block disabled={name.trim() === ''} onPress={save}>
              {copy.save}
            </Button>
            <Button variant="quiet" size="sm" block onPress={() => close(true)}>
              {copy.notNow}
            </Button>
          </View>
        </>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  body: {
    fontSize: 16,
    lineHeight: 23,
    marginTop: 8,
  },
  inputWrap: {
    marginTop: 18,
    paddingHorizontal: 16,
  },
  input: {
    height: 50,
    fontSize: 17,
  },
  actions: {
    gap: 8,
    marginTop: 16,
  },
})
