import { Component, Fragment, type ReactNode } from 'react'
import type { GameId } from '@/core/games/catalog'
import { writeJSON } from '@/core/storage'

interface Props {
  gameId: GameId
  /** Leaves the game when even a fresh board can't be shown. */
  onGiveUp: () => void
  children: ReactNode
}

interface State {
  failed: boolean
  /** Bumped to mount the game again from scratch. */
  attempt: number
}

/**
 * A save its game's check let through but the screen can't draw: forget the
 * save and start the game fresh, rather than crash every time it opens.
 */
export class GameErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, attempt: 0 }

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true }
  }

  componentDidCatch() {
    if (this.state.attempt > 0) {
      this.props.onGiveUp()
      return
    }
    writeJSON(`game:${this.props.gameId}`, null)
    this.setState({ failed: false, attempt: 1 })
  }

  render() {
    if (this.state.failed) return null
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>
  }
}
