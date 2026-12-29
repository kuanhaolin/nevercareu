import type { Camera, Scene, WebGLRenderer } from 'three';

/** One full-screen 3D place. The shell owns the renderer and calls exactly one view per frame. */
export interface View {
  readonly scene: Scene;
  readonly camera: Camera;
  /** Take over the screen. `arriving` is true when the user just flew in through the clouds. */
  enter(arriving: boolean): void;
  leave(): void;
  update(dt: number): void;
  resize(width: number, height: number): void;
  /** Radians that north has turned clockwise on screen. */
  north(): number;
  /** Swing round until north is up again, keeping the place and the height. */
  faceNorth(): void;
  /** The rental or the shop page of the menu opened, or '' when it closed. Only a campus has them. */
  browse?(what: 'rent' | 'food' | ''): void;
}

export interface ViewContext {
  renderer: WebGLRenderer;
  /** Phones and tablets: fewer trees, smaller shadows. */
  small: boolean;
  /** The visitor asked their device for less motion. */
  calm: boolean;
}
