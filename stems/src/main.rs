// [cheesecake] the parts that depend on the system: the sound, the app's silence, the one-mixer rule
#[cfg_attr(target_os = "linux", path = "linux/audio.rs")]
mod audio;
mod live;
mod mixer;
mod model;
#[cfg_attr(target_os = "linux", path = "linux/os.rs")]
mod os;
#[cfg_attr(target_os = "linux", path = "linux/quiet.rs")]
mod quiet;

use live::Word;
use std::{
    env,
    io::{BufRead, Write},
    path::PathBuf,
    sync::mpsc::channel,
    thread,
};

const HELP: &str = "zenith-stems: turn drums, bass, other and vocals of one app up and down, live.

  zenith-stems run [--app NAME|PID] [--levels D B O V] [--device N]
      then type: drums 0 | bass 50 | other 100 | vocals 0 | levels D B O V
                 playing 0|1 | app NAME|PID | parts 0|1 | quit
      with parts 1 it prints \"parts DBOV\" about 30 times a second: how loud
      each stem is before its slider, from 0 to z
  zenith-stems file IN OUT D B O V   raw 32-bit float, 44.1 kHz, stereo
  zenith-stems restore               stop a running mixer and put the volume back

Levels are percent, 0 to 200. The default app is Spotify.";

const STEMS: [&str; 4] = ["drums", "bass", "other", "vocals"];

/// Prints a line; a reader that went away is no reason to stop.
pub fn say(line: &str) {
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{line}").and_then(|()| out.flush());
}

fn level(text: Option<&str>) -> Option<f32> {
    text?.trim_end_matches('%').parse::<f32>().ok().filter(|v| v.is_finite()).map(|v| (v / 100.0).clamp(0.0, 2.0))
}

fn levels<'a>(mut from: impl Iterator<Item = &'a str>) -> Option<[f32; 4]> {
    Some([level(from.next())?, level(from.next())?, level(from.next())?, level(from.next())?])
}

fn word(line: &str) -> Option<Word> {
    // [cheesecake] .NET may put a byte order mark in front of the first line
    let line = line.trim_start_matches('\u{feff}');
    let (name, rest) = line.trim().split_once(' ').unwrap_or((line.trim(), ""));
    Some(match name {
        "app" => Word::App(rest.trim().into()),
        "levels" => Word::Levels(levels(rest.split_whitespace())?),
        "playing" => Word::Playing(rest.trim() != "0"),
        "parts" => Word::Parts(rest.trim() == "1"),
        "quit" => Word::Quit,
        _ => Word::Level(STEMS.iter().position(|s| *s == name)?, level(Some(rest.trim()))?),
    })
}

fn main() {
    let home = env::var_os("ZENITH_STEMS_HOME")
        .map(PathBuf::from)
        .or_else(|| env::current_exe().ok()?.parent().map(Into::into))
        .unwrap_or_default();
    let args: Vec<String> = env::args().skip(1).collect();
    let after = |flag: &str| args.iter().position(|a| a == flag).map(|at| args[at + 1..].iter().map(String::as_str));
    let device = after("--device").and_then(|mut a| a.next()?.parse().ok()).unwrap_or(0);
    let volume = home.join("volume.txt");
    os::start();

    match args.first().map(String::as_str) {
        Some("run") => {
            let Some(asked) = os::take_over(&home) else {
                return say("state error Another stem mixer does not stop.");
            };
            quiet::restore(&volume);
            // [cheesecake] puts the volume back even when this process is killed
            os::guard_me();
            let app = after("--app").and_then(|mut a| a.next()).unwrap_or("spotify").to_owned();
            let start = after("--levels").and_then(levels).unwrap_or([1.0; 4]);
            let (tell, words) = channel();
            let leave = tell.clone();
            thread::spawn(move || {
                asked.wait();
                let _ = leave.send(Word::Quit);
            });
            thread::spawn(move || {
                for line in std::io::stdin().lock().lines() {
                    let Ok(line) = line else { break };
                    if let Some(word) = word(&line) {
                        let _ = tell.send(word);
                    }
                }
            });
            live::run(&home, device, Some(app), start, words);
        }
        Some("guard") => os::guard(args.get(1).map(String::as_str), &volume),
        Some("restore") => {
            os::take_over(&home);
            quiet::restore(&volume);
        }
        Some("file") => {
            let Some(at) = levels(args.iter().skip(3).map(String::as_str)) else { return say(HELP) };
            if let Err(e) = live::file(&home, device, &args[1], &args[2], at) {
                say(&format!("error {e}"));
                std::process::exit(1);
            }
        }
        _ => say(HELP),
    }
}
