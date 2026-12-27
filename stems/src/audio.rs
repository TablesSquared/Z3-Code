use std::{collections::HashMap, ptr, sync::mpsc, time::Duration};
use windows::{
    Win32::{
        Foundation::CloseHandle,
        Media::Audio::*,
        System::{
            Com::{StructuredStorage::*, *},
            Diagnostics::ToolHelp::*,
            Variant::VT_BLOB,
        },
    },
    core::*,
};

pub const RATE: u32 = 44100;
/// The app's volume while we play in its place, 46 dB down. Lower is no better:
/// Windows hands over nothing at all once peaks stay under about 0.00005.
pub const LOW: f32 = 0.005;

const FLOAT: WAVEFORMATEX = WAVEFORMATEX {
    wFormatTag: 3,
    nChannels: 2,
    nSamplesPerSec: RATE,
    nAvgBytesPerSec: RATE * 8,
    nBlockAlign: 8,
    wBitsPerSample: 32,
    cbSize: 0,
};
const CONVERT: u32 = AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;

/// Every process: id, parent, name in lower case.
pub fn processes() -> HashMap<u32, (u32, String)> {
    let mut all = HashMap::new();
    unsafe {
        let Ok(list) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return all };
        let mut each = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(list, &mut each);
        while more.is_ok() {
            let end = each.szExeFile.iter().position(|c| *c == 0).unwrap_or(260);
            let name = String::from_utf16_lossy(&each.szExeFile[..end]).to_lowercase();
            all.insert(each.th32ProcessID, (each.th32ParentProcessID, name));
            more = Process32NextW(list, &mut each);
        }
        let _ = CloseHandle(list);
    }
    all
}

/// The first process of an app, from any of its processes or its name.
pub fn app(wanted: &str) -> Option<(u32, String)> {
    let all = processes();
    let wanted = wanted.to_lowercase();
    let mut id = match wanted.parse() {
        Ok(id) => id,
        Err(_) => {
            let file = if wanted.ends_with(".exe") { wanted } else { wanted + ".exe" };
            *all.iter().find(|(_, p)| p.1 == file)?.0
        }
    };
    let name = all.get(&id)?.1.clone();
    for _ in 0..16 {
        match all.get(&all[&id].0) {
            Some(parent) if parent.1 == name && all[&id].0 != id => id = all[&id].0,
            _ => break,
        }
    }
    // [cheesecake] an app that started this mixer would hear itself
    let mut up = std::process::id();
    for _ in 0..32 {
        if up == id {
            return None;
        }
        up = all.get(&up)?.0;
        if !all.contains_key(&up) {
            break;
        }
    }
    Some((id, name))
}

/// The app is still the process it was.
pub fn alive(process: u32, name: &str) -> bool {
    app(&process.to_string()).is_some_and(|a| a.1 == name)
}

#[implement(IActivateAudioInterfaceCompletionHandler)]
struct Done(mpsc::Sender<()>);

impl IActivateAudioInterfaceCompletionHandler_Impl for Done_Impl {
    fn ActivateCompleted(&self, _: Ref<IActivateAudioInterfaceAsyncOperation>) -> Result<()> {
        let _ = self.0.send(());
        Ok(())
    }
}

/// The sound of one app and its children.
pub struct Listener {
    client: IAudioClient,
    capture: IAudioCaptureClient,
}

impl Listener {
    pub fn open(process: u32) -> Result<Self> {
        unsafe {
            let mut options = AUDIOCLIENT_ACTIVATION_PARAMS {
                ActivationType: AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK,
                Anonymous: AUDIOCLIENT_ACTIVATION_PARAMS_0 {
                    ProcessLoopbackParams: AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS {
                        TargetProcessId: process,
                        ProcessLoopbackMode: PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE,
                    },
                },
            };
            // [cheesecake] the blob is on our stack, so it must not be freed as a PROPVARIANT
            let mut variant = std::mem::ManuallyDrop::new(PROPVARIANT::default());
            let inner = &mut *variant.Anonymous.Anonymous;
            inner.vt = VT_BLOB;
            inner.Anonymous.blob = BLOB { cbSize: size_of_val(&options) as u32, pBlobData: ptr::from_mut(&mut options).cast() };
            let (tell, told) = mpsc::channel();
            let done: IActivateAudioInterfaceCompletionHandler = Done(tell).into();
            let operation = ActivateAudioInterfaceAsync(
                VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,
                &IAudioClient::IID,
                Some(&*variant),
                &done,
            )?;
            told.recv_timeout(Duration::from_secs(5)).map_err(|_| Error::from(AUDCLNT_E_SERVICE_NOT_RUNNING))?;
            let (mut result, mut made) = (HRESULT(0), None);
            operation.GetActivateResult(&mut result, &mut made)?;
            result.ok()?;
            let client: IAudioClient = made.ok_or(Error::from(AUDCLNT_E_SERVICE_NOT_RUNNING))?.cast()?;
            client.Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK | CONVERT, 5_000_000, 0, &FLOAT, None)?;
            let capture = client.GetService()?;
            client.Start()?;
            Ok(Self { client, capture })
        }
    }

    /// Hands over each packet that is waiting; an empty slice with a length is silence.
    pub fn read(&self, mut take: impl FnMut(&[[f32; 2]], usize)) -> Result<()> {
        unsafe {
            while self.capture.GetNextPacketSize()? > 0 {
                let (mut data, mut frames, mut flags) = (ptr::null_mut(), 0, 0);
                self.capture.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
                if flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0 || data.is_null() {
                    take(&[], frames as usize);
                } else {
                    take(std::slice::from_raw_parts(data.cast(), frames as usize), frames as usize);
                }
                self.capture.ReleaseBuffer(frames)?;
            }
        }
        Ok(())
    }
}

impl Drop for Listener {
    fn drop(&mut self) {
        unsafe { _ = self.client.Stop() }
    }
}

fn devices() -> Result<IMMDeviceEnumerator> {
    unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }
}

fn name_of(device: &IMMDevice) -> Result<String> {
    unsafe {
        let id = device.GetId()?;
        let text = id.to_string().unwrap_or_default();
        CoTaskMemFree(Some(id.0.cast()));
        Ok(text)
    }
}

pub fn default_output() -> Result<String> {
    unsafe { name_of(&devices()?.GetDefaultAudioEndpoint(eRender, eConsole)?) }
}

/// The default output.
pub struct Speaker {
    pub id: String,
    client: IAudioClient,
    render: IAudioRenderClient,
}

impl Speaker {
    pub fn open() -> Result<Self> {
        unsafe {
            let device = devices()?.GetDefaultAudioEndpoint(eRender, eConsole)?;
            let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
            client.Initialize(AUDCLNT_SHAREMODE_SHARED, CONVERT, 2_000_000, 0, &FLOAT, None)?;
            let render = client.GetService()?;
            client.Start()?;
            Ok(Self { id: name_of(&device)?, client, render })
        }
    }

    pub fn waiting(&self) -> Result<usize> {
        unsafe { Ok(self.client.GetCurrentPadding()? as usize) }
    }

    pub fn write(&self, sound: &[[f32; 2]]) -> Result<()> {
        unsafe {
            let to = self.render.GetBuffer(sound.len() as u32)?;
            ptr::copy_nonoverlapping(sound.as_ptr(), to.cast(), sound.len());
            self.render.ReleaseBuffer(sound.len() as u32, 0)
        }
    }

    /// Stops at once and gives back how many frames were not heard yet.
    pub fn stop(&self) -> usize {
        let left = self.waiting().unwrap_or(0);
        unsafe {
            let _ = self.client.Stop();
            let _ = self.client.Reset();
        }
        left
    }

    pub fn start(&self) {
        unsafe { _ = self.client.Start() }
    }
}

impl Drop for Speaker {
    fn drop(&mut self) {
        self.stop();
    }
}

/// Volume controls of an app, on every output: a key and the control.
pub fn volumes(app: &str) -> Result<Vec<(String, ISimpleAudioVolume)>> {
    let names = processes();
    let mut found = Vec::new();
    unsafe {
        let all = devices()?.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
        for d in 0..all.GetCount()? {
            let device = all.Item(d)?;
            let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else { continue };
            let sessions = manager.GetSessionEnumerator()?;
            for s in 0..sessions.GetCount()? {
                let Ok(session) = sessions.GetSession(s).and_then(|s| s.cast::<IAudioSessionControl2>()) else { continue };
                let Ok(process) = session.GetProcessId() else { continue };
                if names.get(&process).is_some_and(|p| p.1 == app) {
                    let id = session.GetSessionInstanceIdentifier()?;
                    let key = id.to_string().unwrap_or_default();
                    CoTaskMemFree(Some(id.0.cast()));
                    found.push((key, session.cast()?));
                }
            }
        }
    }
    Ok(found)
}

pub fn volume(of: &ISimpleAudioVolume) -> f32 {
    unsafe { of.GetMasterVolume().unwrap_or(LOW) }
}

pub fn set_volume(of: &ISimpleAudioVolume, to: f32) {
    unsafe { _ = of.SetMasterVolume(to, ptr::null()) }
}

pub fn start_com() {
    unsafe { _ = CoInitializeEx(None, COINIT_MULTITHREADED) }
}
