export type HandLandmark = {
  x: number;
  y: number;
  z: number;
};

export type HandInfluence = {
  index: number;
  canvasX: number;
  canvasY: number;
  averageVelocity: number;
  spread: number;
  landmarks: HandLandmark[];
};

export type InteractionMode = "auto" | "attract" | "repel" | "cluster" | "wave" | "vortex";

const BASE_BACKGROUND = { r: 8, g: 10, b: 20 };

export class ParticleSystem {
  private count: number = 0;
  private capacity: number;
  
  // Structure of Arrays (SoA) for performance
  private x: Float32Array;
  private y: Float32Array;
  private vx: Float32Array;
  private vy: Float32Array;
  private size: Float32Array;
  private hue: Float32Array;
  private energy: Float32Array;

  private trailStrength = 0.65;
  private mode: InteractionMode = "auto";
  private elapsed = 0;
  private width: number;
  private height: number;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    maxParticles = 1500
  ) {
    this.width = ctx.canvas.width;
    this.height = ctx.canvas.height;
    this.capacity = maxParticles;

    // Initialize TypedArrays
    this.x = new Float32Array(maxParticles);
    this.y = new Float32Array(maxParticles);
    this.vx = new Float32Array(maxParticles);
    this.vy = new Float32Array(maxParticles);
    this.size = new Float32Array(maxParticles);
    this.hue = new Float32Array(maxParticles);
    this.energy = new Float32Array(maxParticles);

    this.setParticleCount(Math.floor(maxParticles * 0.6));
  }

  private initParticle(i: number) {
    this.x[i] = Math.random() * this.width;
    this.y[i] = Math.random() * this.height;
    this.vx[i] = (Math.random() - 0.5) * 0.3;
    this.vy[i] = (Math.random() - 0.5) * 0.3;
    this.size[i] = Math.random() * 1.2 + 0.5;
    this.hue[i] = Math.floor(Math.random() * 360);
    this.energy[i] = Math.random();
  }

  setInteractionMode(mode: InteractionMode) {
    this.mode = mode;
  }

  setTrailStrength(strength: number) {
    this.trailStrength = Math.min(Math.max(strength, 0), 0.98);
  }

  setParticleCount(count: number) {
    const target = Math.max(10, Math.min(count, this.capacity));
    
    if (target > this.count) {
      // Add particles
      for (let i = this.count; i < target; i++) {
        this.initParticle(i);
      }
    }
    
    this.count = target;
  }

  resize(width: number, height: number) {
    const prevWidth = this.width || 1;
    const prevHeight = this.height || 1;

    this.width = width;
    this.height = height;
    this.ctx.canvas.width = width;
    this.ctx.canvas.height = height;

    const scaleX = width / prevWidth;
    const scaleY = height / prevHeight;

    for (let i = 0; i < this.count; i++) {
      this.x[i] *= scaleX;
      this.y[i] *= scaleY;
    }
  }

  step(deltaMs: number, hands: HandInfluence[]) {
    this.elapsed += deltaMs;
    this.fadeBackground();
    this.updateParticles(deltaMs, hands);
    this.drawParticles();
  }

  private fadeBackground() {
    const fade = 1 - this.trailStrength;
    // Optimization: Use integer RGB values directly
    this.ctx.globalCompositeOperation = "source-over";
    this.ctx.fillStyle = `rgba(${BASE_BACKGROUND.r}, ${BASE_BACKGROUND.g}, ${BASE_BACKGROUND.b}, ${fade})`;
    this.ctx.fillRect(0, 0, this.width, this.height);
  }

  private updateParticles(deltaMs: number, hands: HandInfluence[]) {
    const dt = Math.max(deltaMs / 16.666, 0.1);
    const damping = 0.985;
    const width = this.width;
    const height = this.height;

    // Pre-calculate mode specific constants if possible
    const isWave = this.mode === "wave";
    const isVortex = this.mode === "vortex";
    
    let vortexCenter = { x: 0, y: 0 };
    if (isVortex && hands.length > 0) {
      vortexCenter = this.resolveVortexCenter(hands);
    }

    let nearestHandCache: { hand: HandInfluence, dx: number, dy: number, dist: number } | null = null;

    for (let i = 0; i < this.count; i++) {
      let ax = (Math.random() - 0.5) * 0.02;
      let ay = (Math.random() - 0.5) * 0.02;

      // Hand interactions
      for (let h = 0; h < hands.length; h++) {
        const hand = hands[h];
        const dx = hand.canvasX - this.x[i];
        const dy = hand.canvasY - this.y[i];
        // Optimization: Avoid sqrt if not strictly necessary for logic, but we need it for normalization
        const distSq = dx * dx + dy * dy + 1;
        const dist = Math.sqrt(distSq);
        
        // Normalize
        const normX = dx / dist;
        const normY = dy / dist;

        const influence = this.computeHandInfluence(hand, dist);
        ax += normX * influence;
        ay += normY * influence;

        if (hand.spread < 0.18) {
          this.vx[i] *= 0.94;
          this.vy[i] *= 0.94;
        }
      }

      // Mode forces
      if (isWave) {
        if (hands.length > 0) {
           // Find nearest hand for this particle
           // Optimization: Inline the search to avoid object allocation
           let minDistSq = Infinity;
           let ndx = 0;
           let ndy = 0;
           
           for (let h = 0; h < hands.length; h++) {
             const hand = hands[h];
             const cdx = this.x[i] - hand.canvasX;
             const cdy = this.y[i] - hand.canvasY;
             const dSq = cdx * cdx + cdy * cdy;
             if (dSq < minDistSq) {
               minDistSq = dSq;
               ndx = cdx;
               ndy = cdy;
             }
           }
           
           const safeDist = Math.sqrt(minDistSq) + 1;
           const wavePhase = safeDist * 0.02 - this.elapsed * 0.003;
           const intensity = Math.sin(wavePhase) * (90 / (safeDist + 240)) * dt;
           
           ax += (ndx / safeDist) * intensity;
           ay += (ndy / safeDist) * intensity;
        }
      } else if (isVortex) {
        if (hands.length > 0) {
          const dx = this.x[i] - vortexCenter.x;
          const dy = this.y[i] - vortexCenter.y;
          const dist = Math.max(Math.sqrt(dx * dx + dy * dy), 1);
          const swirl = Math.min(0.28, 120 / (dist + 260)) * dt;
          const pull = (60 / (dist + 320)) * dt;
          
          ax += -dy * swirl - dx * pull;
          ay += dx * swirl - dy * pull;
        }
      }

      // Physics integration
      this.vx[i] = this.vx[i] * damping + ax * dt;
      this.vy[i] = this.vy[i] * damping + ay * dt;
      this.x[i] += this.vx[i] * dt * 1.2;
      this.y[i] += this.vy[i] * dt * 1.2;

      // Screen wrapping
      if (this.x[i] < 0) this.x[i] = width + (this.x[i] % width);
      else if (this.x[i] > width) this.x[i] %= width;
      
      if (this.y[i] < 0) this.y[i] = height + (this.y[i] % height);
      else if (this.y[i] > height) this.y[i] %= height;

      // Energy update
      const speed = Math.abs(this.vx[i]) + Math.abs(this.vy[i]);
      this.energy[i] = Math.max(0, Math.min(1, this.energy[i] * 0.97 + speed * 0.015));
    }
  }

  private resolveVortexCenter(hands: HandInfluence[]) {
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < hands.length; i++) {
      sumX += hands[i].canvasX;
      sumY += hands[i].canvasY;
    }
    return {
      x: sumX / hands.length,
      y: sumY / hands.length
    };
  }

  private computeHandInfluence(hand: HandInfluence, dist: number) {
    const clampedDist = Math.max(dist, 1);
    // Optimization: pre-calculate inverse square
    const invDistSq = 1 / (clampedDist * clampedDist);
    const base = 2200 * invDistSq;
    const velocityLevel = Math.min(hand.averageVelocity, 2.5);

    if (this.mode === "attract") {
      return base * 0.4;
    }
    if (this.mode === "repel") {
      return -base * 0.6 * (1 + velocityLevel * 0.4);
    }
    if (this.mode === "cluster") {
      return base * (hand.spread < 0.22 ? 0.8 : 0.1);
    }

    if (hand.spread < 0.2) {
      return base * 0.65;
    }
    if (velocityLevel > 0.6) {
      return -base * (0.45 + velocityLevel * 0.3);
    }
    return base * 0.25;
  }

  private drawParticles() {
    this.ctx.globalCompositeOperation = "lighter";
    
    // Optimization: Batch drawing is hard with varying colors, but we can optimize the loop.
    // Using fillRect for small particles is significantly faster than arc.
    
    for (let i = 0; i < this.count; i++) {
      const energy = this.energy[i];
      const size = this.size[i] + energy * 1.4;
      
      // Optimization: Skip off-screen particles (though wrapping handles most)
      // Construct color string only when needed
      const brightness = 0.45 + energy * 0.55;
      const alpha = 0.22 + energy * 0.4;
      const lightness = Math.floor(brightness * 50 + 30);
      
      this.ctx.fillStyle = `hsla(${this.hue[i]}, 85%, ${lightness}%, ${alpha})`;
      
      // Use rect for performance on many small particles
      // It looks like a pixel/square but at small sizes it's fine and much faster
      this.ctx.beginPath();
      this.ctx.arc(this.x[i], this.y[i], size, 0, Math.PI * 2);
      this.ctx.fill();
    }
  }
}
