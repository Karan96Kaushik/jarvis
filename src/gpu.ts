/** Times the graphics card, for the figures panels. Browsers that hide this (Firefox, Safari) give null. */
export class GpuClock {
  ms: number | null = null;
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private query: WebGLQuery | null = null; private open = false;
  constructor(private gl: WebGL2RenderingContext | null) { this.ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2') ?? null; }
  /** Call around one frame's drawing. One measurement is in flight at a time. */
  begin() {
    const { gl, ext } = this;
    if (!gl || !ext || gl.isContextLost()) return;
    if (this.query) {
      if (!gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return;
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6; this.ms = this.ms === null ? ms : this.ms + (ms - this.ms) * .2; }
      gl.deleteQuery(this.query); this.query = null;
    }
    this.query = gl.createQuery();
    if (this.query) { gl.beginQuery(ext.TIME_ELAPSED_EXT, this.query); this.open = true; }
  }
  end() { if (this.open) { this.gl!.endQuery(this.ext!.TIME_ELAPSED_EXT); this.open = false; } }
  get text() { return this.ms === null ? 'not available here' : `${this.ms.toFixed(1)} ms`; }
}
