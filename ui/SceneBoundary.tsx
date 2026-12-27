'use client';

import { Component, type ReactNode } from 'react';

type Props = { children: ReactNode; fallback?: ReactNode };

/**
 * Contains errors from decorative 3D scenes. `Canvas` throws when the browser
 * cannot create a WebGL context, which would otherwise take down the whole page.
 */
export default class SceneBoundary extends Component<
  Props,
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed
      ? (this.props.fallback ?? null)
      : this.props.children;
  }
}
