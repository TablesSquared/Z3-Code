use ort::{
    session::{Session, builder::SessionBuilder},
    value::TensorRef,
};
use realfft::{ComplexToReal, RealFftPlanner, RealToComplex, num_complex::Complex32};
use std::{path::Path, sync::Arc};

type Res<T> = Result<T, Box<dyn std::error::Error>>;

const FFT: usize = 4096;
const HOP: usize = 1024;
const BINS: usize = 2048;
const FRAMES: usize = 168;
// [cheesecake] samples left of the first frame's own start, from the padding Demucs trained with
const LEAD: usize = FFT / 2 + HOP / 2 * 3;

/// Samples the model hears at once (3.9 s).
pub const WINDOW: usize = FRAMES * HOP;
/// Samples between two runs (0.51 s).
#[cfg(windows)]
pub const STEP: usize = 22 * HOP;
/// Samples between two runs (2.04 s): a processor needs longer for one.
#[cfg(target_os = "linux")]
pub const STEP: usize = 88 * HOP;
/// Samples it hears past the part that is played.
pub const LOOK: usize = 22 * HOP;
/// Overlap of two results.
pub const FADE: usize = HOP;
/// Samples per result and channel.
pub const OUT: usize = STEP + FADE;

// [cheesecake] frames in the trimmed model output; must match tools/export.py
const OUT_FRAMES: usize = STEP / HOP + 5;
// [cheesecake] frames that touch no padding, so they can move along with the window
const INNER: std::ops::Range<usize> = 2..166;
const MOVE: usize = STEP / HOP;

#[cfg(windows)]
const RUNTIME: &str = "onnxruntime.dll";
#[cfg(windows)]
const MODEL: &str = "htdemucs-live.onnx";
#[cfg(target_os = "linux")]
const RUNTIME: &str = "libonnxruntime.so";
#[cfg(target_os = "linux")]
const MODEL: &str = "htdemucs-cpu.onnx";

/// The graphics card.
#[cfg(windows)]
fn provider(to: SessionBuilder, device: i32) -> Res<SessionBuilder> {
    Ok(to
        .with_memory_pattern(false)?
        .with_intra_threads(1)?
        // [cheesecake] DirectML's fused graph gives noise for this model
        .with_config_entry("ep.dml.disable_graph_fusion", "1")?
        .with_execution_providers([ort::ep::DirectML::default().with_device_id(device).build().error_on_failure()])?)
}

/// The processor.
#[cfg(target_os = "linux")]
fn provider(to: SessionBuilder, _device: i32) -> Res<SessionBuilder> {
    let threads = std::thread::available_parallelism().map_or(4, |n| (n.get() / 2).clamp(1, 4));
    // [cheesecake] threads that wait by spinning would keep the processor busy between two runs
    Ok(to.with_intra_threads(threads)?.with_intra_op_spinning(false)?)
}

pub struct Model {
    session: Session,
    forward: Arc<dyn RealToComplex<f32>>,
    inverse: Arc<dyn ComplexToReal<f32>>,
    window: Vec<f32>,
    raw: Vec<f32>,
    mag: Vec<f32>,
    mix: Vec<f32>,
}

impl Model {
    pub fn open(home: &Path, device: i32) -> Res<Self> {
        let runtime = ort::init_from(home.join(RUNTIME))?.with_telemetry(false).build()?;
        let session = provider(Session::builder(&runtime)?.with_parallel_execution(false)?, device)?
            .commit_from_file(home.join(MODEL))?;
        let mut plan = RealFftPlanner::<f32>::new();
        Ok(Self {
            session,
            forward: plan.plan_fft_forward(FFT),
            inverse: plan.plan_fft_inverse(FFT),
            window: (0..FFT).map(|i| 0.5 - 0.5 * (std::f32::consts::TAU * i as f32 / FFT as f32).cos()).collect(),
            raw: vec![0.0; 4 * BINS * FRAMES],
            mag: vec![0.0; 4 * BINS * FRAMES],
            mix: vec![0.0; 2 * WINDOW],
        })
    }

    /// `x`: left then right, `WINDOW` samples each. `out`: 4 stems x left/right x `OUT` samples.
    /// `moved`: this window is the last one moved on by `STEP`.
    pub fn run(&mut self, x: &[f32], moved: bool, out: &mut [f32]) -> Res<()> {
        self.spectrum(x, moved);
        let (mean, dev) = normalise(x, &mut self.mix);
        let (mag_mean, mag_dev) = normalise(&self.raw, &mut self.mag);
        let found = self.session.run(ort::inputs![
            "mix" => TensorRef::from_array_view(([1usize, 2, WINDOW], &self.mix[..]))?,
            "mag" => TensorRef::from_array_view(([1usize, 4, BINS, FRAMES], &self.mag[..]))?,
        ])?;
        let (_, spec) = found["spec"].try_extract_tensor::<f32>()?;
        let (_, wave) = found["wave"].try_extract_tensor::<f32>()?;
        if spec.len() != 16 * BINS * OUT_FRAMES || wave.len() != 8 * OUT {
            return Err("the model file does not fit this version".into());
        }
        // [cheesecake] squared windows of four overlapping frames add up to 1.5
        let scale = 1.0 / (FFT as f32).sqrt() / 1.5;
        let mut bins = self.inverse.make_input_vec();
        let mut frame = self.inverse.make_output_vec();
        let mut scratch = self.inverse.make_scratch_vec();
        let mut sum = vec![0f32; (OUT_FRAMES - 1) * HOP + FFT];
        for channel in 0..8 {
            sum.fill(0.0);
            let re = &spec[channel * 2 * BINS * OUT_FRAMES..][..BINS * OUT_FRAMES];
            let im = &spec[(channel * 2 + 1) * BINS * OUT_FRAMES..][..BINS * OUT_FRAMES];
            for f in 0..OUT_FRAMES {
                for (bin, z) in bins[..BINS].iter_mut().enumerate() {
                    let at = bin * OUT_FRAMES + f;
                    *z = Complex32::new(re[at] * mag_dev + mag_mean, im[at] * mag_dev + mag_mean);
                }
                bins[0].im = 0.0;
                bins[BINS] = Complex32::default();
                self.inverse.process_with_scratch(&mut bins, &mut frame, &mut scratch)?;
                for ((y, v), w) in sum[f * HOP..][..FFT].iter_mut().zip(&frame).zip(&self.window) {
                    *y += v * w * scale;
                }
            }
            let wave = &wave[channel * OUT..][..OUT];
            for ((y, s), w) in out[channel * OUT..][..OUT].iter_mut().zip(&sum[LEAD..]).zip(wave) {
                *y = s + w * dev + mean;
            }
        }
        if out.iter().any(|v| !v.is_finite()) {
            return Err("this graphics card gives broken results".into());
        }
        Ok(())
    }

    fn spectrum(&mut self, x: &[f32], moved: bool) {
        let kept = INNER.start..INNER.end - MOVE;
        if moved {
            for row in self.raw.chunks_exact_mut(FRAMES) {
                row.copy_within(INNER.start + MOVE..INNER.end, INNER.start);
            }
        }
        let scale = 1.0 / (FFT as f32).sqrt();
        let mut frame = self.forward.make_input_vec();
        let mut bins = self.forward.make_output_vec();
        let mut scratch = self.forward.make_scratch_vec();
        for channel in 0..2 {
            let x = &x[channel * WINDOW..][..WINDOW];
            let (re, im) = self.raw[channel * 2 * BINS * FRAMES..][..2 * BINS * FRAMES].split_at_mut(BINS * FRAMES);
            for f in (0..FRAMES).filter(|f| !moved || !kept.contains(f)) {
                let start = (f * HOP) as isize - (HOP / 2 * 3) as isize;
                if INNER.contains(&f) {
                    let part = &x[start as usize..][..FFT];
                    for ((v, s), w) in frame.iter_mut().zip(part).zip(&self.window) {
                        *v = s * w;
                    }
                } else {
                    for (i, (v, w)) in frame.iter_mut().zip(&self.window).enumerate() {
                        *v = x[mirror(start + i as isize)] * w;
                    }
                }
                let _ = self.forward.process_with_scratch(&mut frame, &mut bins, &mut scratch);
                for (bin, z) in bins[..BINS].iter().enumerate() {
                    re[bin * FRAMES + f] = z.re * scale;
                    im[bin * FRAMES + f] = z.im * scale;
                }
            }
        }
    }
}

fn mirror(at: isize) -> usize {
    let last = WINDOW as isize - 1;
    (if at < 0 { -at } else if at > last { 2 * last - at } else { at }) as usize
}

fn normalise(from: &[f32], to: &mut [f32]) -> (f32, f32) {
    let sum: f64 = from.chunks(1024).map(|c| c.iter().sum::<f32>() as f64).sum();
    let mean = (sum / from.len() as f64) as f32;
    let square: f64 = from.chunks(1024).map(|c| c.iter().map(|v| (v - mean) * (v - mean)).sum::<f32>() as f64).sum();
    let dev = (square / from.len() as f64).sqrt() as f32 + 1e-5;
    let by = 1.0 / dev;
    for (t, f) in to.iter_mut().zip(from) {
        *t = (f - mean) * by;
    }
    (mean, dev)
}
