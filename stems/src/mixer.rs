use crate::model::{FADE, LOOK, OUT, STEP, WINDOW};

const HEARD: usize = 1 << 18;
const KEPT: usize = 1 << 17;

/// The sound as it came in, the stems found in it, and the mix of both.
/// Positions count frames since the start.
pub struct Mixer {
    heard: Vec<[f32; 2]>,
    stems: Vec<[f32; 8]>,
    pub fed: usize,
    /// Everything before this can be played.
    pub ready: usize,
    /// End of the next window.
    pub next: usize,
    target: [f32; 4],
    gain: [f32; 4],
}

impl Mixer {
    pub fn new(levels: [f32; 4]) -> Self {
        Self {
            heard: vec![[0.0; 2]; HEARD],
            stems: vec![[0.0; 8]; KEPT],
            fed: 0,
            ready: 0,
            next: STEP,
            target: levels,
            gain: levels,
        }
    }

    pub fn set(&mut self, levels: [f32; 4]) {
        self.target = levels;
    }

    pub fn neutral(&self) -> bool {
        self.target == [1.0; 4]
    }

    pub fn push(&mut self, frame: [f32; 2]) {
        self.heard[self.fed % HEARD] = frame;
        self.fed += 1;
    }

    /// Takes back silence at the end, as far as no window has used it. `busy`: the next one is being worked on.
    pub fn trim(&mut self, busy: bool) {
        let floor = if busy { self.next } else { self.next - STEP };
        while self.fed > floor && quiet(self.heard[(self.fed - 1) % HEARD]) {
            self.fed -= 1;
        }
    }

    /// Copies the window that ends at `next`. False: nothing to hear in the part that counts.
    pub fn window(&self, to: &mut [f32]) -> bool {
        let (left, right) = to.split_at_mut(WINDOW);
        for i in 0..WINDOW {
            let v = if self.next + i >= WINDOW { self.heard[(self.next + i - WINDOW) % HEARD] } else { [0.0; 2] };
            left[i] = v[0];
            right[i] = v[1];
        }
        (WINDOW - OUT - LOOK..WINDOW).any(|i| !quiet([left[i], right[i]]))
    }

    /// Adds the stems for the window that ends at `next`; `None` leaves the sound as it is.
    pub fn accept(&mut self, found: Option<&[f32]>) {
        let end = self.next as isize - LOOK as isize;
        for i in 0..OUT {
            let at = end - OUT as isize + i as isize;
            if at < 0 {
                continue;
            }
            let slot = &mut self.stems[at as usize % KEPT];
            let new: [f32; 8] = found.map_or([0.0; 8], |f| std::array::from_fn(|c| f[c * OUT + i]));
            if i < FADE {
                let w = (i as f32 + 0.5) / FADE as f32;
                for (s, n) in slot.iter_mut().zip(new) {
                    *s += (n - *s) * w;
                }
            } else {
                *slot = new;
            }
        }
        self.ready = (end - FADE as isize).max(0) as usize;
        self.next += STEP;
    }

    /// The mix at `at`, which must be before `ready`. Call once per frame played.
    pub fn frame(&mut self, at: usize) -> [f32; 2] {
        let (o, s) = (self.heard[at % HEARD], self.stems[at % KEPT]);
        let mut out = o;
        for i in 0..4 {
            // [cheesecake] about 8 ms to follow a slider, so no clicks
            self.gain[i] += (self.target[i] - self.gain[i]) * 0.003;
            if (self.target[i] - self.gain[i]).abs() < 1e-4 {
                self.gain[i] = self.target[i];
            }
            let by = self.gain[i] - 1.0;
            out[0] += by * s[i * 2];
            out[1] += by * s[i * 2 + 1];
        }
        out
    }
}

pub fn quiet(v: [f32; 2]) -> bool {
    v[0].abs() < 2e-5 && v[1].abs() < 2e-5
}
