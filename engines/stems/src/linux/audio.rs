//! Sound through PulseAudio or PipeWire, with the tools of `pulseaudio-utils`: the app plays into a
//! silent output of our own, `parec` records that and `pacat` plays the mix.
use std::{
    cell::RefCell,
    fs,
    io::{self, Read, Write},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{Arc, Mutex, mpsc},
    thread,
    time::Instant,
};

pub const RATE: u32 = 44100;
/// Only for the Windows volume trick; here the recorded sound is the app's own.
pub const LOW: f32 = 1.0;
/// The silent output the app plays into.
pub const SINK: &str = "zenith_stems";
const FORMAT: [&str; 5] = ["--format=float32le", "--rate=44100", "--channels=2", "--raw", "--client-name=zenith-stems"];

pub fn pactl(args: &[&str]) -> io::Result<String> {
    let done = Command::new("pactl").args(args).env("LC_ALL", "C").stderr(Stdio::null()).output()?;
    if !done.status.success() {
        return Err(io::Error::other("pactl failed"));
    }
    Ok(String::from_utf8_lossy(&done.stdout).into_owned())
}

/// Every output: number and name.
pub fn sinks() -> io::Result<Vec<(u32, String)>> {
    let text = pactl(&["list", "short", "sinks"])?;
    Ok(text
        .lines()
        .filter_map(|line| {
            let mut parts = line.split('\t');
            Some((parts.next()?.parse().ok()?, parts.next()?.into()))
        })
        .collect())
}

/// One stream that plays.
#[derive(Default)]
pub struct Input {
    pub id: u32,
    pub sink: u32,
    process: u32,
    names: Vec<String>,
}

impl Input {
    pub fn of(&self, app: &str) -> bool {
        self.names.iter().any(|n| n == app)
    }
}

pub fn inputs() -> io::Result<Vec<Input>> {
    Ok(parse(&pactl(&["list", "sink-inputs"])?))
}

fn parse(text: &str) -> Vec<Input> {
    let mut all: Vec<Input> = Vec::new();
    for line in text.lines() {
        if let Some(id) = line.strip_prefix("Sink Input #") {
            all.push(Input { id: id.trim().parse().unwrap_or(0), ..Input::default() });
            continue;
        }
        let Some(input) = all.last_mut() else { continue };
        if let Some(sink) = line.strip_prefix("\tSink: ") {
            input.sink = sink.trim().parse().unwrap_or(0);
        } else if let Some((key, value)) = line.strip_prefix("\t\t").and_then(|p| p.split_once(" = ")) {
            let value = value.trim_matches('"');
            match key {
                "application.name" | "application.process.binary" => input.names.push(value.to_lowercase()),
                "application.process.id" => input.process = value.parse().unwrap_or(0),
                _ => {}
            }
        }
    }
    all
}

/// The parent of a process; `None` for one that has ended.
fn stat(process: u32) -> Option<u32> {
    let stat = fs::read_to_string(format!("/proc/{process}/stat")).ok()?;
    let mut after = stat.rsplit_once(')')?.1.split_whitespace();
    if after.next()? == "Z" {
        return None;
    }
    after.next()?.parse().ok()
}

fn comm(process: u32) -> Option<String> {
    stat(process)?;
    Some(fs::read_to_string(format!("/proc/{process}/comm")).ok()?.trim_end().to_lowercase())
}

/// The first process of an app, from its number or its name; else the process of a stream with that name.
pub fn app(wanted: &str) -> Option<(u32, String)> {
    let wanted = wanted.to_lowercase();
    if let Ok(id) = wanted.parse() {
        return Some((id, comm(id)?));
    }
    // [cheesecake] the system keeps only 15 letters of a process's name
    let short = wanted.get(..15).unwrap_or(&wanted).to_owned();
    let same = |id: &u32| comm(*id).is_some_and(|c| c == short);
    let found = fs::read_dir("/proc")
        .ok()?
        .filter_map(|e| e.ok()?.file_name().to_str()?.parse().ok())
        .filter(same)
        .min();
    let id = match found {
        Some(mut id) => {
            for _ in 0..16 {
                match stat(id).filter(same) {
                    Some(up) => id = up,
                    None => break,
                }
            }
            id
        }
        None => inputs().ok()?.iter().find(|i| i.of(&wanted))?.process,
    };
    Some((id, wanted))
}

/// The app is still the process it was.
pub fn alive(process: u32, name: &str) -> bool {
    if process == 0 {
        return app(name).is_some();
    }
    stat(process).is_some()
}

/// Makes the silent output, unless it is there.
pub fn silent_sink() -> io::Result<()> {
    if sinks()?.iter().any(|s| s.1 == SINK) {
        return Ok(());
    }
    let name = format!("sink_name={SINK}");
    pactl(&["load-module", "module-null-sink", &name, "rate=44100", "channels=2", "sink_properties=device.description=Zenith-Stems"])?;
    Ok(())
}

/// The sound in the silent output.
pub struct Listener {
    child: Child,
    heard: mpsc::Receiver<Vec<[f32; 2]>>,
}

impl Listener {
    pub fn open(_process: u32) -> io::Result<Self> {
        silent_sink()?;
        let mut child = Command::new("parec")
            .arg(format!("--device={SINK}.monitor"))
            .args(FORMAT)
            .arg("--latency-msec=20")
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?;
        let mut from = child.stdout.take().ok_or(io::ErrorKind::BrokenPipe)?;
        let (tell, heard) = mpsc::channel();
        thread::spawn(move || {
            let mut bytes = [0; 8192];
            let mut had = 0;
            while let Ok(n @ 1..) = from.read(&mut bytes[had..]) {
                had += n;
                let whole = had - had % 8;
                let sound = bytes[..whole]
                    .chunks_exact(8)
                    .map(|b| [0, 4].map(|i| f32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]])))
                    .collect();
                if tell.send(sound).is_err() {
                    return;
                }
                bytes.copy_within(whole..had, 0);
                had -= whole;
            }
        });
        Ok(Self { child, heard })
    }

    /// Hands over each packet that is waiting.
    pub fn read(&self, mut take: impl FnMut(&[[f32; 2]], usize)) -> io::Result<()> {
        loop {
            match self.heard.try_recv() {
                Ok(sound) => take(&sound, sound.len()),
                Err(mpsc::TryRecvError::Empty) => return Ok(()),
                Err(mpsc::TryRecvError::Disconnected) => return Err(io::ErrorKind::BrokenPipe.into()),
            }
        }
    }
}

impl Drop for Listener {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// The output the user chose; never the silent one.
pub fn default_output() -> io::Result<String> {
    let name = pactl(&["get-default-sink"])?.trim().to_owned();
    if name.is_empty() || name == SINK {
        return Err(io::ErrorKind::NotFound.into());
    }
    Ok(name)
}

/// The default output, or any real one while the silent one is the default.
pub fn real_output() -> io::Result<String> {
    default_output().or_else(|_| sinks()?.into_iter().map(|s| s.1).find(|s| s != SINK).ok_or(io::ErrorKind::NotFound.into()))
}

struct Playing {
    child: Child,
    to: ChildStdin,
    /// Frames handed to `pacat`.
    written: usize,
    /// Seconds it says were heard, and when it said so.
    heard: Arc<Mutex<(f64, Instant)>>,
}

impl Playing {
    fn open(id: &str) -> io::Result<Self> {
        // [cheesecake] --verbose makes it report how far it has played
        let mut child = Command::new("pacat")
            .args(["--playback", "--verbose", "--latency-msec=60"])
            .arg(format!("--device={id}"))
            .args(FORMAT)
            .env("LC_ALL", "C")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()?;
        let to = child.stdin.take().ok_or(io::ErrorKind::BrokenPipe)?;
        let mut from = child.stderr.take().ok_or(io::ErrorKind::BrokenPipe)?;
        let heard = Arc::new(Mutex::new((0.0, Instant::now())));
        let tell = heard.clone();
        thread::spawn(move || {
            let mut bytes = [0; 1024];
            while let Ok(n @ 1..) = from.read(&mut bytes) {
                let text = String::from_utf8_lossy(&bytes[..n]);
                let time = text.rsplit("Time: ").find_map(|t| t.split_once(" sec")?.0.parse::<f64>().ok());
                if let (Some(time), Ok(mut heard)) = (time, tell.lock()) {
                    // [cheesecake] unchanged means it stands still
                    if time > heard.0 {
                        *heard = (time, Instant::now());
                    }
                }
            }
        });
        Ok(Self { child, to, written: 0, heard })
    }

    fn waiting(&self) -> usize {
        let played = self.heard.lock().map_or(0.0, |h| if h.0 > 0.0 { h.0 + h.1.elapsed().as_secs_f64().min(0.05) } else { 0.0 });
        self.written.saturating_sub((played * RATE as f64) as usize)
    }
}

impl Drop for Playing {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

pub struct Speaker {
    pub id: String,
    now: RefCell<Option<Playing>>,
}

impl Speaker {
    pub fn open() -> io::Result<Self> {
        let id = real_output()?;
        let now = Playing::open(&id)?;
        Ok(Self { id, now: RefCell::new(Some(now)) })
    }

    pub fn waiting(&self) -> io::Result<usize> {
        if let Some(now) = self.now.borrow_mut().as_mut()
            && now.child.try_wait()?.is_none()
        {
            return Ok(now.waiting());
        }
        Err(io::ErrorKind::BrokenPipe.into())
    }

    pub fn write(&self, sound: &[[f32; 2]]) -> io::Result<()> {
        let mut now = self.now.borrow_mut();
        let now = now.as_mut().ok_or(io::ErrorKind::BrokenPipe)?;
        let bytes: Vec<u8> = sound.iter().flatten().flat_map(|v| v.to_le_bytes()).collect();
        now.to.write_all(&bytes)?;
        now.written += sound.len();
        Ok(())
    }

    /// Stops at once and gives back how many frames were not heard yet.
    pub fn stop(&self) -> usize {
        self.now.borrow_mut().take().map_or(0, |now| now.waiting())
    }

    pub fn start(&self) {
        let mut now = self.now.borrow_mut();
        if now.is_none() {
            *now = Playing::open(&self.id).ok();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_streams_pactl_lists() {
        let found = parse(
            "Sink Input #7\n\tDriver: x\n\tSink: 3\n\tProperties:\n\t\tapplication.name = \"Spotify\"\n\t\tapplication.process.id = \"42\"\nSink Input #9\n\tSink: 1\n",
        );
        assert_eq!((found[0].id, found[0].sink, found[0].process), (7, 3, 42));
        assert!(found[0].of("spotify") && !found[1].of("spotify"));
        assert_eq!(found[1].id, 9);
    }
}
