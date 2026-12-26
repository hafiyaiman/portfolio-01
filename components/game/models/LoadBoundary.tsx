"use client";

import { Component, Suspense, type ReactNode } from "react";
import { useGLTF } from "@react-three/drei";

type Props = {
  /** What the children load, as given to useGLTF. */
  files: string[];
  /** Milliseconds until the next try. Without it, the children stay away. */
  retry?: number;
  fallback?: ReactNode;
  children: ReactNode;
};

/** Keeps a failed car download from ending the game. */
export class LoadBoundary extends Component<Props, { failed: boolean; again: boolean }> {
  state = { failed: false, again: false };
  private timer?: ReturnType<typeof setTimeout>;
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    useGLTF.clear(this.props.files);
    clearTimeout(this.timer);
    if (this.props.retry) this.timer = setTimeout(() => this.setState({ failed: false, again: true }), this.props.retry);
  }
  componentWillUnmount() {
    clearTimeout(this.timer);
  }
  render() {
    const { children, fallback = null } = this.props;
    if (this.state.failed) return fallback;
    // A second try must not hide what is already on screen.
    return this.state.again ? <Suspense fallback={fallback}>{children}</Suspense> : children;
  }
}
