import type { Results, SelfieSegmentation } from '@mediapipe/selfie_segmentation';
import binaryPbUrl from '@mediapipe/selfie_segmentation/selfie_segmentation.binarypb?url';
import solutionJsUrl from '@mediapipe/selfie_segmentation/selfie_segmentation_solution_simd_wasm_bin.js?url';
import solutionWasmUrl from '@mediapipe/selfie_segmentation/selfie_segmentation_solution_simd_wasm_bin.wasm?url';
import fallbackSolutionJsUrl from '@mediapipe/selfie_segmentation/selfie_segmentation_solution_wasm_bin.js?url';
import fallbackSolutionWasmUrl from '@mediapipe/selfie_segmentation/selfie_segmentation_solution_wasm_bin.wasm?url';
import tfliteUrl from '@mediapipe/selfie_segmentation/selfie_segmentation.tflite?url';
import landscapeTfliteUrl from '@mediapipe/selfie_segmentation/selfie_segmentation_landscape.tflite?url';

export type VideoBackgroundMode = 'none' | 'blur' | 'image';

const SEGMENTATION_ASSETS: Record<string, string> = {
  'selfie_segmentation.binarypb': binaryPbUrl,
  'selfie_segmentation.tflite': tfliteUrl,
  'selfie_segmentation_landscape.tflite': landscapeTfliteUrl,
  'selfie_segmentation_solution_simd_wasm_bin.js': solutionJsUrl,
  'selfie_segmentation_solution_simd_wasm_bin.data': 'data:application/octet-stream;base64,',
  'selfie_segmentation_solution_simd_wasm_bin.wasm': solutionWasmUrl,
  'selfie_segmentation_solution_wasm_bin.js': fallbackSolutionJsUrl,
  'selfie_segmentation_solution_wasm_bin.data': 'data:application/octet-stream;base64,',
  'selfie_segmentation_solution_wasm_bin.wasm': fallbackSolutionWasmUrl,
};

function drawCover(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number
) {
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  const dx = (width - drawWidth) / 2;
  const dy = (height - drawHeight) / 2;
  ctx.drawImage(source, dx, dy, drawWidth, drawHeight);
}

export class VideoBackgroundProcessor {
  readonly outputTrack: MediaStreamTrack;

  private readonly sourceTrack: MediaStreamTrack;
  private readonly video: HTMLVideoElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private segmentation: SelfieSegmentation | null = null;
  private animationFrame = 0;
  private stopped = false;
  private mode: Exclude<VideoBackgroundMode, 'none'> = 'blur';
  private backgroundImage: HTMLImageElement | null = null;

  private constructor(sourceTrack: MediaStreamTrack) {
    this.sourceTrack = sourceTrack;
    const settings = sourceTrack.getSettings();
    const width = Math.min(960, Math.max(320, settings.width || 640));
    const height = Math.min(540, Math.max(240, settings.height || 360));

    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.srcObject = new MediaStream([sourceTrack]);

    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('canvas-unavailable');
    this.ctx = ctx;

    const stream = this.canvas.captureStream(15);
    const output = stream.getVideoTracks()[0];
    if (!output) throw new Error('capture-stream-unavailable');
    this.outputTrack = output;
  }

  static async create(
    sourceTrack: MediaStreamTrack,
    options: { mode: Exclude<VideoBackgroundMode, 'none'>; imageUrl?: string | null }
  ): Promise<VideoBackgroundProcessor> {
    const processor = new VideoBackgroundProcessor(sourceTrack);
    processor.mode = options.mode;
    try {
      await processor.video.play();
      if (options.imageUrl) {
        await processor.setImage(options.imageUrl);
      }
      const mod = await import('@mediapipe/selfie_segmentation');
      const segmentation = new mod.SelfieSegmentation({
        locateFile: (file) => SEGMENTATION_ASSETS[file] || file,
      });
      segmentation.setOptions({ selfieMode: true, modelSelection: 1 });
      segmentation.onResults((results) => processor.render(results));
      processor.segmentation = segmentation;
      await segmentation.initialize();
      processor.pumpFrames();
      return processor;
    } catch (err) {
      processor.stop();
      throw err;
    }
  }

  setMode(mode: Exclude<VideoBackgroundMode, 'none'>) {
    this.mode = mode;
  }

  async setImage(imageUrl: string | null): Promise<void> {
    if (!imageUrl) {
      this.backgroundImage = null;
      return;
    }
    const image = new Image();
    image.decoding = 'async';
    image.src = imageUrl;
    await image.decode();
    this.backgroundImage = image;
  }

  stop() {
    this.stopped = true;
    cancelAnimationFrame(this.animationFrame);
    this.video.pause();
    this.video.srcObject = null;
    this.outputTrack.stop();
    void this.segmentation?.close().catch(() => {});
    this.segmentation = null;
  }

  private pumpFrames = () => {
    if (this.stopped) return;
    if (this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      void this.segmentation?.send({ image: this.video }).catch(() => {
        this.drawFallbackFrame();
      });
    }
    this.animationFrame = requestAnimationFrame(this.pumpFrames);
  };

  private drawBackground() {
    const { width, height } = this.canvas;
    this.ctx.save();
    if (this.mode === 'blur') {
      this.ctx.filter = 'blur(16px) saturate(1.05)';
      drawCover(
        this.ctx,
        this.video,
        this.video.videoWidth || width,
        this.video.videoHeight || height,
        width,
        height
      );
      this.ctx.filter = 'none';
      this.ctx.fillStyle = 'rgba(8, 22, 38, 0.16)';
      this.ctx.fillRect(0, 0, width, height);
    } else if (this.backgroundImage) {
      drawCover(
        this.ctx,
        this.backgroundImage,
        this.backgroundImage.naturalWidth,
        this.backgroundImage.naturalHeight,
        width,
        height
      );
    } else {
      const gradient = this.ctx.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, '#0B1B2D');
      gradient.addColorStop(0.55, '#1F3D5A');
      gradient.addColorStop(1, '#B99A55');
      this.ctx.fillStyle = gradient;
      this.ctx.fillRect(0, 0, width, height);
      this.ctx.fillStyle = 'rgba(255,255,255,0.05)';
      for (let x = -height; x < width; x += 48) {
        this.ctx.fillRect(x, 0, 10, height * 2);
      }
    }
    this.ctx.restore();
  }

  private drawFallbackFrame() {
    if (this.stopped || this.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    this.ctx.save();
    drawCover(
      this.ctx,
      this.video,
      this.video.videoWidth || this.canvas.width,
      this.video.videoHeight || this.canvas.height,
      this.canvas.width,
      this.canvas.height
    );
    this.ctx.restore();
  }

  private render(results: Results) {
    if (this.stopped) return;
    const { width, height } = this.canvas;
    this.ctx.save();
    this.ctx.clearRect(0, 0, width, height);
    this.ctx.globalCompositeOperation = 'copy';
    this.ctx.drawImage(results.segmentationMask, 0, 0, width, height);
    this.ctx.globalCompositeOperation = 'source-in';
    this.ctx.drawImage(results.image, 0, 0, width, height);
    this.ctx.globalCompositeOperation = 'destination-over';
    this.drawBackground();
    this.ctx.restore();
  }
}
