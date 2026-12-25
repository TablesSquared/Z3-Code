use crate::{
    audio::{self, LOW, Listener, RATE, Speaker},
    mixer::Mixer,
    model::{FADE, LOOK, Model, OUT, STEP, WINDOW},
    quiet::Quiet,
    say,
};
use std::{
    path::Path,
    sync::mpsc::{Receiver, RecvTimeoutError, channel},
    thread,
    time::{Duration, Instant},
};

const MS: usize = RATE as usize / 1000;
/// Sound kept waiting in the output.
const AHEAD: usize = 70 * MS;
const JOIN: usize = 1024;
/// Between two words about the loudness of the stems.
const TOLD: usize = 30 * MS;

pub enum Word {
    App(String),
    Levels([f32; 4]),
    Level(usize, f32),
    Playing(bool),
    /// Say how loud each stem is.
    Parts(bool),
    Quit,
}

struct Job {
    sound: Vec<f32>,
    moved: bool,
    turn: u32,
}

struct Found {
    job: Job,
    stems: Vec<f32>,
    error: Option<String>,
}

/// Plays the app through the model until told to stop.
pub fn run(home: &Path, device: i32, mut app: Option<String>, mut levels: [f32; 4], words: Receiver<Word>) {
    say("state loading");
    let (ask, jobs) = channel::<Job>();
    let (tell, found) = channel::<Found>();
    let (opened, open) = channel::<Result<Duration, String>>();
    let at = home.to_path_buf();
    thread::spawn(move || {
        let warm = || -> Result<(Model, Duration), Box<dyn std::error::Error>> {
            let mut model = Model::open(&at, device)?;
            let noise: Vec<f32> = (0..2 * WINDOW).map(|i| ((i * 7919 % 1000) as f32 - 500.0) / 5000.0).collect();
            let mut out = vec![0.0; 8 * OUT];
            let mut took = Duration::ZERO;
            for _ in 0..3 {
                let start = Instant::now();
                model.run(&noise, false, &mut out)?;
                took = start.elapsed();
            }
            Ok((model, took))
        };
        let mut model = match warm() {
            Ok((model, took)) => {
                let _ = opened.send(Ok(took));
                model
            }
            Err(e) => {
                let _ = opened.send(Err(e.to_string()));
                return;
            }
        };
        let mut stems = vec![0.0; 8 * OUT];
        for job in jobs {
            let error = model.run(&job.sound, job.moved, &mut stems).err().map(|e| e.to_string());
            if tell.send(Found { job, stems: stems.clone(), error }).is_err() {
                return;
            }
        }
    });

    let file = home.join("volume.txt");
    let mut took = None;
    let mut playing = true;
    let mut parts = false;
    let mut turn = 0;
    'app: loop {
        // [cheesecake] wait for the app, and for the model the first time
        let mut told = false;
        let (process, name) = loop {
            if let Ok(result) = open.try_recv() {
                match result {
                    Ok(t) if t.as_secs_f32() < 0.6 * STEP as f32 / RATE as f32 => took = Some(t),
                    Ok(_) => return say("state error This graphics card is too slow for live stems."),
                    Err(e) => return say(&format!("state error {}", e.lines().next().unwrap_or("The model did not start."))),
                }
            }
            if let Some(found) = app.as_deref().and_then(audio::app) {
                break found;
            }
            if took.is_some() && !told {
                told = true;
                say("state waiting");
            }
            match words.recv_timeout(Duration::from_millis(500)) {
                Ok(Word::App(a)) => app = Some(a),
                Ok(Word::Levels(l)) => levels = l,
                Ok(Word::Level(i, l)) => levels[i] = l,
                Ok(Word::Playing(p)) => playing = p,
                Ok(Word::Parts(p)) => parts = p,
                Ok(Word::Quit) | Err(RecvTimeoutError::Disconnected) => return,
                Err(RecvTimeoutError::Timeout) => {}
            }
        };
        let Ok(mut listener) = Listener::open(process) else {
            return say("state error Windows did not let the mixer hear the app.");
        };
        turn += 1;
        let mut hush = Quiet::new(&name, file.clone());
        let mut mixer = Mixer::new(levels);
        let mut spare = Some(Job { sound: vec![0.0; 2 * WINDOW], moved: false, turn });
        let mut last_run = 0;
        let mut speaker: Option<Speaker> = None;
        let mut play = 0;
        let mut delay = 0;
        let mut master = 0f32;
        let mut filling = false;
        let mut starved = 0;
        let mut drift = 0f32;
        let mut down = false;
        let mut still = !playing;
        let mut loud = 0;
        let mut needed = Instant::now();
        let mut fed_at = Instant::now();
        let mut checked = Instant::now();
        let mut scanned = Instant::now();
        let mut block = Vec::with_capacity(AHEAD);
        let mut told = play;

        loop {
            let mut word = words.recv_timeout(Duration::from_millis(if still { 40 } else { 10 }));
            loop {
                match word {
                    Ok(Word::Quit) | Err(RecvTimeoutError::Disconnected) => {
                        // [cheesecake] fade the old sound out while the app comes back
                        if let Some(speaker) = speaker.as_ref().filter(|_| !still) {
                            let n = (30 * MS).min(mixer.ready.saturating_sub(play));
                            block.clear();
                            block.extend((0..n).map(|i| mixer.frame(play + i).map(|v| v * master * (1.0 - i as f32 / n as f32))));
                            let _ = speaker.write(&block);
                            thread::sleep(Duration::from_millis(60));
                        }
                        hush.restore();
                        thread::sleep(Duration::from_millis(40));
                        return;
                    }
                    Ok(Word::App(a)) => {
                        let next = audio::app(&a);
                        app = Some(a);
                        if next.as_ref().is_some_and(|n| n.0 != process) {
                            hush.restore();
                            continue 'app;
                        }
                    }
                    Ok(Word::Levels(l)) => levels = l,
                    Ok(Word::Level(i, l)) => levels[i] = l,
                    Ok(Word::Parts(p)) => parts = p,
                    Ok(Word::Playing(p)) => {
                        playing = p;
                        if still == p {
                            still = !p;
                            loud = 0;
                            if still {
                                mixer.trim(spare.is_none());
                            }
                            if let Some(s) = &speaker {
                                if still {
                                    play -= s.stop().min(play);
                                } else {
                                    s.start();
                                }
                            }
                            // [cheesecake] fill up first, so it goes on in one piece
                            (filling, master) = (true, 0.0);
                            fed_at = Instant::now();
                        }
                    }
                    Err(RecvTimeoutError::Timeout) => break,
                }
                word = words.try_recv().map_err(|e| match e {
                    std::sync::mpsc::TryRecvError::Empty => RecvTimeoutError::Timeout,
                    _ => RecvTimeoutError::Disconnected,
                });
            }
            mixer.set(levels);
            if parts || !mixer.neutral() {
                needed = Instant::now();
            }

            if speaker.is_some() {
                if checked.elapsed() > Duration::from_millis(50) {
                    checked = Instant::now();
                    down = hush.check();
                }
                if scanned.elapsed() > Duration::from_millis(400) {
                    scanned = Instant::now();
                    hush.scan();
                    if hush.lost() {
                        hush.restore();
                        return say("state error The app changes its own volume, so the mixer cannot replace its sound.");
                    }
                    if audio::app(&process.to_string()).is_none_or(|a| a.1 != name) {
                        hush.restore();
                        continue 'app;
                    }
                    if audio::default_output().is_ok_and(|id| speaker.as_ref().is_some_and(|s| s.id != id)) {
                        speaker = Speaker::open().ok().or(speaker);
                    }
                }
            }

            let boost = hush.before / LOW;
            let mut got = false;
            let heard = listener.read(|sound, frames| {
                got = true;
                let peak = sound.iter().flatten().fold(0f32, |a, v| a.max(v.abs()));
                // [cheesecake] ears first: only turn up what is certainly turned down
                let by = if down && peak <= LOW * 1.5 { boost } else { 1.0 };
                if still {
                    loud = if peak * by > 1e-3 { loud + 1 } else { 0 };
                    if peak * by < 2e-5 {
                        return;
                    }
                }
                for i in 0..frames {
                    mixer.push(sound.get(i).map_or([0.0; 2], |v| [v[0] * by, v[1] * by]));
                }
            });
            if heard.is_err() {
                match Listener::open(process) {
                    Ok(l) => listener = l,
                    Err(_) => thread::sleep(Duration::from_millis(200)),
                }
            }
            if got {
                fed_at = Instant::now();
            } else if !still && fed_at.elapsed() > Duration::from_millis(60) {
                // [cheesecake] an app without sound sends nothing, time goes on
                let frames = (fed_at.elapsed().as_secs_f32() * RATE as f32) as usize;
                for _ in 0..frames.min(WINDOW / 4) {
                    mixer.push([0.0; 2]);
                }
                fed_at = Instant::now();
            }
            if still && loud > 10 {
                still = false;
                if let Some(s) = &speaker {
                    s.start();
                }
                (filling, master) = (true, 0.0);
            }

            if let Ok(result) = open.try_recv() {
                match result {
                    Ok(t) if t.as_secs_f32() < 0.6 * STEP as f32 / RATE as f32 => took = Some(t),
                    Ok(_) => return say("state error This graphics card is too slow for live stems."),
                    Err(e) => return say(&format!("state error {}", e.lines().next().unwrap_or("The model did not start."))),
                }
            }
            if let Ok(f) = found.try_recv() {
                if let Some(e) = f.error {
                    hush.restore();
                    return say(&format!("state error {}", e.lines().next().unwrap_or("The model stopped.")));
                }
                // [cheesecake] an answer for the sound of an earlier app is dropped
                if f.job.turn == turn {
                    mixer.accept(Some(&f.stems));
                    spare = Some(f.job);
                }
            }
            while mixer.fed >= mixer.next {
                let Some(mut job) = spare.take() else { break };
                let wanted = took.is_some() && needed.elapsed() < Duration::from_secs(15);
                if wanted && mixer.window(&mut job.sound) {
                    job.moved = last_run + STEP == mixer.next;
                    last_run = mixer.next;
                    let _ = ask.send(job);
                    break;
                }
                mixer.accept(None);
                spare = Some(job);
            }

            if speaker.is_none() {
                let Some(took) = took else { continue };
                if delay == 0 {
                    delay = LOOK + STEP + FADE + AHEAD + 80 * MS + (took.as_secs_f32() * 1.4 * RATE as f32) as usize;
                    needed = Instant::now();
                }
                if mixer.fed < delay + STEP || mixer.ready + delay < mixer.fed + AHEAD || still {
                    continue;
                }
                match Speaker::open() {
                    Ok(s) => speaker = Some(s),
                    Err(_) => return say("state error No sound output found."),
                }
                hush.scan();
                play = mixer.fed - delay;
                say(&format!("state on {}", delay / MS));
            }
            let Some(out) = &speaker else { continue };
            if still {
                continue;
            }
            let Ok(waiting) = out.waiting() else {
                speaker = Speaker::open().ok().or(speaker);
                continue;
            };
            let level = mixer.fed as f32 - play as f32 - delay as f32;
            if filling {
                filling = level < 0.0;
                drift = 0.0;
                continue;
            }
            drift += (level - drift) * 0.01;
            // [cheesecake] two clocks drift apart: jump the difference with a short blend
            if drift.abs() > (30 * MS) as f32 {
                let to = (play as isize + drift as isize).max(0) as usize;
                drift = 0.0;
                if to + JOIN < mixer.ready && play + JOIN < mixer.ready {
                    block.clear();
                    for i in 0..JOIN {
                        let (a, b, w) = (mixer.frame(play + i), mixer.frame(to + i), i as f32 / JOIN as f32);
                        block.push([0, 1].map(|c| ((a[c] * (1.0 - w) + b[c] * w) * master).clamp(-1.0, 1.0)));
                    }
                    play = to + JOIN;
                    let _ = out.write(&block);
                    continue;
                }
            }
            let room = AHEAD.saturating_sub(waiting);
            let n = room.min(mixer.ready.saturating_sub(play));
            if n < room && waiting < 5 * MS {
                // [cheesecake] the card is busy: wait a little longer from now on
                starved += 1;
                filling = true;
                delay = (delay + 60 * MS).min(2 * RATE as usize);
                say(&format!("state on {} late {starved}", delay / MS));
                master = 0.0;
                continue;
            }
            block.clear();
            for i in 0..n {
                master = (master + 1.0 / (10 * MS) as f32).min(1.0);
                block.push(mixer.frame(play + i).map(|v| (v * master).clamp(-1.0, 1.0)));
            }
            play += n;
            if n > 0 {
                let _ = out.write(&block);
            }
            // [cheesecake] said when written, so it arrives about when it is heard
            if told > play || play - told > AHEAD {
                told = play.saturating_sub(TOLD);
            }
            if parts && play - told >= TOLD {
                say(&format!("parts {}", mixer.loudness(told..play)));
                told = play;
            }
        }
    }
}

/// Runs a sound file (32-bit float, 44.1 kHz, stereo) through the same steps.
pub fn file(home: &Path, device: i32, from: &str, to: &str, levels: [f32; 4]) -> Result<(), Box<dyn std::error::Error>> {
    let sound: Vec<[f32; 2]> =
        std::fs::read(from)?.chunks_exact(8).map(|b| [0, 4].map(|i| f32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]))).collect();
    let mut model = Model::open(home, device)?;
    let mut mixer = Mixer::new(levels);
    let (mut window, mut stems) = (vec![0.0; 2 * WINDOW], vec![0.0; 8 * OUT]);
    let mut bytes = Vec::with_capacity(sound.len() * 8);
    let (mut play, mut last, mut runs, mut time) = (0, 0, 0, Duration::ZERO);
    let mut input = sound.iter();
    while play < sound.len() {
        while mixer.fed < mixer.next {
            mixer.push(*input.next().unwrap_or(&[0.0; 2]));
        }
        if mixer.window(&mut window) {
            let start = Instant::now();
            model.run(&window, last + STEP == mixer.next, &mut stems)?;
            time += start.elapsed();
            runs += 1;
            last = mixer.next;
            mixer.accept(Some(&stems));
        } else {
            mixer.accept(None);
        }
        while play < mixer.ready.min(sound.len()) {
            for v in mixer.frame(play) {
                bytes.extend(v.to_le_bytes());
            }
            play += 1;
        }
    }
    std::fs::write(to, bytes)?;
    say(&format!("{runs} runs, {:.1} ms each", time.as_secs_f32() * 1000.0 / runs.max(1) as f32));
    Ok(())
}
