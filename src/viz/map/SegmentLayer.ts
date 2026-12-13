import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl';
import { translateMatrix } from './mercator';
import { FOREVER, type SegmentBuffer } from './segments';

export type Rgba = readonly [number, number, number, number];

export interface SegmentLayerStyle {
  /** Line width in CSS pixels. */
  width: number;
  /** Settled colour for each palette index (straight alpha, 0..1). */
  colors: readonly Rgba[];
  /** Colour a piece has when it has just appeared; fades into `colors`. */
  fresh?: readonly Rgba[];
  /** How many steps the fresh colour takes to fade. */
  trail?: number;
}

const MAX_KINDS = 4;

const VERTEX_SHADER = `#version 300 es
precision highp float;
uniform mat4 u_matrix;
uniform vec2 u_viewport;
uniform float u_width;
uniform float u_step;
uniform float u_trail;
uniform vec4 u_colors[${MAX_KINDS}];
uniform vec4 u_fresh[${MAX_KINDS}];

in vec2 a_corner;   // x: 0 at the start, 1 at the end; y: -1 or +1 across the line
in vec4 a_ends;
in float a_order;
in float a_until;
in float a_kind;

out vec4 v_color;
out float v_across;

void main() {
  if (a_order > u_step || u_step >= a_until) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // outside the clip volume
    return;
  }
  vec4 a = u_matrix * vec4(a_ends.xy, 0.0, 1.0);
  vec4 b = u_matrix * vec4(a_ends.zw, 0.0, 1.0);
  vec2 half_vp = u_viewport * 0.5;
  vec2 dir = b.xy / b.w * half_vp - a.xy / a.w * half_vp;
  float len = length(dir);
  dir = len > 0.0 ? dir / len : vec2(1.0, 0.0);
  vec2 normal = vec2(-dir.y, dir.x);

  // Extend each piece by half a width past its ends so joints have no gaps.
  float half_w = u_width * 0.5 + 0.5;
  vec2 offset = (normal * a_corner.y + dir * (a_corner.x * 2.0 - 1.0)) * half_w;
  vec4 p = mix(a, b, a_corner.x);
  p.xy += offset / half_vp * p.w;
  gl_Position = p;

  int k = int(a_kind);
  float age = a_order < 0.0 ? 1e9 : u_step - a_order;
  float heat = 1.0 - clamp(age / max(u_trail, 1.0), 0.0, 1.0);
  v_color = mix(u_colors[k], u_fresh[k], heat);
  v_across = a_corner.y * half_w;
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform float u_width;
in vec4 v_color;
in float v_across;
out vec4 frag;
void main() {
  // One pixel of anti-aliasing at the line edge.
  float edge = clamp(u_width * 0.5 + 0.5 - abs(v_across), 0.0, 1.0);
  float alpha = v_color.a * edge;
  frag = vec4(v_color.rgb * alpha, alpha);
}`;

/**
 * Draws many straight line pieces in one instanced draw call. Each piece is
 * visible for steps in [order, until); moving the animation only changes the
 * `u_step` uniform, so scrubbing through tens of thousands of explored edges
 * costs nothing.
 */
export class SegmentLayer implements CustomLayerInterface {
  readonly type = 'custom';
  readonly renderingMode = '2d';

  private map: MapLibreMap | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private buffers: WebGLBuffer[] = [];
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private data: SegmentBuffer | null = null;
  private dirty = false;
  private step = Infinity;

  constructor(
    readonly id: string,
    private style: SegmentLayerStyle,
  ) {}

  setData(data: SegmentBuffer | null, step = Infinity): void {
    this.data = data;
    this.step = step;
    this.dirty = true;
    this.map?.triggerRepaint();
  }

  setStep(step: number): void {
    this.step = step;
    this.map?.triggerRepaint();
  }

  setStyle(style: Partial<SegmentLayerStyle>): void {
    this.style = { ...this.style, ...style };
    this.map?.triggerRepaint();
  }

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext): void {
    this.map = map;
    this.program = linkProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
    for (const name of [
      'u_matrix', 'u_viewport', 'u_width', 'u_step', 'u_trail', 'u_colors', 'u_fresh',
    ]) {
      this.uniforms[name] = gl.getUniformLocation(this.program, name);
    }
    this.dirty = true;
  }

  onRemove(_map: MapLibreMap, gl: WebGL2RenderingContext): void {
    this.buffers.forEach((b) => gl.deleteBuffer(b));
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.program) gl.deleteProgram(this.program);
    this.buffers = [];
    this.vao = null;
    this.program = null;
    this.map = null;
  }

  render(gl: WebGL2RenderingContext, options: CustomRenderMethodInput): void {
    if (!this.program || !this.data || this.data.count === 0) return;
    if (this.dirty) this.upload(gl, this.data);

    const ratio = window.devicePixelRatio || 1;
    const { colors, fresh = colors, trail = 1, width } = this.style;
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(
      this.uniforms.u_matrix!,
      false,
      translateMatrix(options.defaultProjectionData.mainMatrix, this.data.originX, this.data.originY),
    );
    gl.uniform2f(this.uniforms.u_viewport!, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(this.uniforms.u_width!, width * ratio);
    gl.uniform1f(this.uniforms.u_step!, Math.min(this.step, FOREVER / 2));
    gl.uniform1f(this.uniforms.u_trail!, trail);
    gl.uniform4fv(this.uniforms.u_colors!, flattenPalette(colors));
    gl.uniform4fv(this.uniforms.u_fresh!, flattenPalette(fresh));

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.data.count);
    gl.bindVertexArray(null);
  }

  private upload(gl: WebGL2RenderingContext, data: SegmentBuffer): void {
    this.buffers.forEach((b) => gl.deleteBuffer(b));
    if (this.vao) gl.deleteVertexArray(this.vao);
    const program = this.program!;

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const attribute = (name: string, values: Float32Array, size: number, divisor: number) => {
      const location = gl.getAttribLocation(program, name);
      const buffer = gl.createBuffer()!;
      this.buffers.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(location, divisor);
    };
    this.buffers = [];
    attribute('a_corner', new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), 2, 0);
    attribute('a_ends', data.ends, 4, 1);
    attribute('a_order', data.order, 1, 1);
    attribute('a_until', data.until ?? new Float32Array(data.count).fill(FOREVER), 1, 1);
    attribute('a_kind', data.kind, 1, 1);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.dirty = false;
  }
}

function flattenPalette(palette: readonly Rgba[]): Float32Array {
  const out = new Float32Array(MAX_KINDS * 4);
  palette.slice(0, MAX_KINDS).forEach((c, i) => out.set(c, i * 4));
  return out;
}

function linkProgram(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`Shader compile failed: ${gl.getShaderInfoLog(shader)}`);
    }
    return shader;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Shader link failed: ${gl.getProgramInfoLog(program)}`);
  }
  return program;
}

/** '#2f6fde' + alpha -> normalised RGBA. */
export function hexColor(hex: string, alpha = 1): Rgba {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha];
}
