#pragma once
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <audiopolicy.h>
#include <avrt.h>
#include <functiondiscoverykeys_devpkey.h>
#include <wrl/client.h>
#include "rhythm_core.h"
#include "rhythm_application_audio.h"
#include <atomic>
#include <mutex>
#include <sstream>
#include <thread>

namespace rhythm {

using Microsoft::WRL::ComPtr;

inline double clockMs() {
  LARGE_INTEGER n;
  LARGE_INTEGER f;
  QueryPerformanceCounter(&n);
  QueryPerformanceFrequency(&f);
  return double(n.QuadPart) * 1000 / f.QuadPart;
}

inline std::string utf8(const std::wstring& w) {
  if (w.empty()) {
    return {};
  }
  int size = WideCharToMultiByte(
      CP_UTF8, 0, w.data(), int(w.size()), nullptr, 0, nullptr, nullptr);
  std::string s(size, 0);
  WideCharToMultiByte(
      CP_UTF8, 0, w.data(), int(w.size()), s.data(), size, nullptr, nullptr);
  return s;
}

inline std::wstring wide(const std::string& s) {
  if (s.empty()) {
    return {};
  }
  int size = MultiByteToWideChar(
      CP_UTF8, MB_ERR_INVALID_CHARS, s.data(), int(s.size()), nullptr, 0);
  std::wstring w(size, 0);
  MultiByteToWideChar(
      CP_UTF8, MB_ERR_INVALID_CHARS, s.data(), int(s.size()), w.data(), size);
  return w;
}

inline std::string jsonString(const std::string& text) {
  std::string out = "\"";
  for (unsigned char c : text) {
    if (c == '"' || c == '\\') {
      out += '\\';
      out += c;
    } else if (c < 32) {
      char b[7];
      sprintf_s(b, "\\u%04x", c);
      out += b;
    } else {
      out += c;
    }
  }
  return out + '"';
}

inline std::string deviceId(IMMDevice* device) {
  LPWSTR id = nullptr;
  if (FAILED(device->GetId(&id))) {
    return {};
  }
  auto result = utf8(id);
  CoTaskMemFree(id);
  return result;
}

inline void appendAudioApplications(IMMDevice* device, std::vector<std::wstring>& applications,
                                    std::string& out) {
  ComPtr<IAudioSessionManager2> manager;
  ComPtr<IAudioSessionEnumerator> sessions;
  int count = 0;
  if (FAILED(device->Activate(__uuidof(IAudioSessionManager2), CLSCTX_ALL, nullptr,
                              reinterpret_cast<void**>(manager.GetAddressOf()))) ||
      FAILED(manager->GetSessionEnumerator(&sessions)) || FAILED(sessions->GetCount(&count))) {
    return;
  }
  for (int i = 0; i < count; ++i) {
    ComPtr<IAudioSessionControl> session;
    ComPtr<IAudioSessionControl2> details;
    DWORD pid = 0;
    if (FAILED(sessions->GetSession(i, &session)) || FAILED(session.As(&details)) ||
        FAILED(details->GetProcessId(&pid)) || !pid || pid == GetCurrentProcessId())
      continue;
    auto path = processImage(pid);
    if (path.empty() ||
        std::any_of(applications.begin(), applications.end(), [&](const auto& item) {
          return CompareStringOrdinal(item.c_str(), -1, path.c_str(), -1, TRUE) == CSTR_EQUAL;
        }))
      continue;
    auto id = "app:" + utf8(path);
    if (id.size() > 512)
      continue;
    const auto name = path.substr(path.find_last_of(L"\\/") + 1);
    applications.push_back(std::move(path));
    out += ",{\"id\":" + jsonString(id) + ",\"name\":" + jsonString(utf8(name)) +
           ",\"default\":false}";
  }
}

inline std::string audioDevices() {
  HRESULT init = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  ComPtr<IMMDeviceEnumerator> en;
  ComPtr<IMMDeviceCollection> devices;
  std::string out = "[]";
  std::vector<std::wstring> applications;

  if (SUCCEEDED(CoCreateInstance(
          __uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&en))) &&
      SUCCEEDED(en->EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE, &devices))) {
    ComPtr<IMMDevice> def;
    en->GetDefaultAudioEndpoint(eRender, eConsole, &def);
    const std::string current = def ? deviceId(def.Get()) : "";
    UINT count = 0;
    devices->GetCount(&count);
    out = "[";
    for (UINT i = 0; i < count; ++i) {
      ComPtr<IMMDevice> d;
      ComPtr<IPropertyStore> props;
      PROPVARIANT v;
      PropVariantInit(&v);
      if (FAILED(devices->Item(i, &d))) {
        continue;
      }
      std::string id = deviceId(d.Get());
      std::string name = id;
      if (SUCCEEDED(d->OpenPropertyStore(STGM_READ, &props)) &&
          SUCCEEDED(props->GetValue(PKEY_Device_FriendlyName, &v)) &&
          v.vt == VT_LPWSTR) {
        name = utf8(v.pwszVal);
      }
      PropVariantClear(&v);
      if (out.size() > 1) {
        out += ',';
      }
      out += "{\"id\":" + jsonString(id) + ",\"name\":" + jsonString(name) +
             ",\"default\":" + (id == current ? "true" : "false") + "}";
      appendAudioApplications(d.Get(), applications, out);
    }
    out += ']';
  }

  devices.Reset();
  en.Reset();
  if (SUCCEEDED(init)) {
    CoUninitialize();
  }
  return out;
}

struct CaptureState {
  Audio audio;
  std::string state = "stopped";
  std::string error;
  std::string endpoint;
  unsigned sampleRate = 0;
  unsigned channels = 0;
  double level = 0;
};

/**
 * Captures system playback audio via event-driven WASAPI Loopback
 * (`AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK`).
 * Maintains a 256-sample sliding mono ring buffer for FFT/envelope rendering,
 * resets the ring buffer on `AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY`, zeroes
 * `sampleQpcMs` when `AUDCLNT_BUFFERFLAGS_TIMESTAMP_ERROR` is flagged, and
 * polls every 500 ms (`lastDefaultCheck`) to seamlessly rebind when the Windows
 * default playback endpoint changes.
 */
class Capture {
  std::mutex mutex_;
  CaptureState state_;
  std::thread thread_;
  HANDLE stop_ = CreateEventW(nullptr, TRUE, FALSE, nullptr);
  std::string requested_;
  uint64_t generation_ = 0;
  uint64_t sequence_ = 0;
  std::mutex tuningMutex_;
  Tuning tuning_;
  uint64_t tuningRevision_ = 0;

  void state(const std::string& value, const std::string& error = "") {
    std::lock_guard<std::mutex> lock(mutex_);
    state_.state = value;
    state_.error = error;
    if (value == "connecting" || value == "unavailable" || value == "waiting-app" ||
        value == "ambiguous-app") {
      if (state_.audio.sequence || !state_.audio.generation) {
        state_.audio = {};
        state_.audio.generation = ++generation_;
      }
      state_.level = 0;
    }
  }

  void run() {
    HRESULT init = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    DWORD task = 0;
    HANDLE mmcss = AvSetMmThreadCharacteristicsW(L"Audio", &task);
    state("connecting");
    while (WaitForSingleObject(stop_, 0) != WAIT_OBJECT_0) {
      try {
        stream();
      } catch (const std::exception& e) {
        state("unavailable", e.what());
      }
      if (WaitForSingleObject(stop_, 500) == WAIT_OBJECT_0) {
        break;
      }
    }
    if (mmcss) {
      AvRevertMmThreadCharacteristics(mmcss);
    }
    if (SUCCEEDED(init)) {
      CoUninitialize();
    }
  }

  static void check(HRESULT hr, const char* message) {
    if (FAILED(hr)) {
      throw std::runtime_error(message);
    }
  }

  void stream() {
    ComPtr<IMMDeviceEnumerator> en;
    ComPtr<IMMDevice> device;
    ComPtr<IAudioClient> client;
    ComPtr<IAudioCaptureClient> capture;

    const bool application = requested_.rfind("app:", 0) == 0;
    const auto appPath = application ? wide(requested_.substr(4)) : std::wstring{};
    const auto target = application ? resolveAudioProcess(appPath) : AudioProcess{};
    AudioHandle process(
        target.pid ? OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, target.pid)
                   : nullptr);
    std::string id = requested_;
    WAVEFORMATEX pcmFormat{WAVE_FORMAT_PCM, 2, 48000, 192000, 4, 16, 0};
    WAVEFORMATEX* raw = &pcmFormat;
    std::unique_ptr<WAVEFORMATEX, decltype(&CoTaskMemFree)> format(nullptr, CoTaskMemFree);
    if (application) {
      if (!target.pid || processStarted(process.get()) != target.started ||
          !imageMatches(process.get(), appPath)) {
        state(target.ambiguous ? "ambiguous-app" : "waiting-app");
        return;
      }
      state("connecting");
      check(activateProcessAudio(target.pid, stop_, client.GetAddressOf()),
            "Cannot capture the selected application");
      if (WaitForSingleObject(process.get(), 0) == WAIT_OBJECT_0) {
        state("waiting-app");
        return;
      }
    } else {
      check(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&en)),
            "Audio device enumeration failed");
      if (requested_ == "default") {
        check(en->GetDefaultAudioEndpoint(eRender, eConsole, &device),
              "No default playback device");
      } else {
        check(en->GetDevice(wide(requested_).c_str(), &device),
              "Selected playback device unavailable");
      }
      id = deviceId(device.Get());
      check(device->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr,
                             reinterpret_cast<void**>(client.GetAddressOf())),
            "Cannot activate loopback audio");
      check(client->GetMixFormat(&raw), "Cannot read audio mix format");
      format.reset(raw);
    }

    bool floating = raw->wFormatTag == WAVE_FORMAT_IEEE_FLOAT;
    bool pcm = raw->wFormatTag == WAVE_FORMAT_PCM;
    if (raw->wFormatTag == WAVE_FORMAT_EXTENSIBLE && raw->cbSize >= 22) {
      const auto* ext = reinterpret_cast<WAVEFORMATEXTENSIBLE*>(raw);
      floating = ext->SubFormat.Data1 == WAVE_FORMAT_IEEE_FLOAT;
      pcm = ext->SubFormat.Data1 == WAVE_FORMAT_PCM;
    }
    const bool validSampleFormat =
        (floating && raw->wBitsPerSample == 32) ||
        (pcm && (raw->wBitsPerSample == 16 || raw->wBitsPerSample == 24 || raw->wBitsPerSample == 32));
    if (!raw->nChannels || !raw->nSamplesPerSec || !validSampleFormat) {
      throw std::runtime_error("Unsupported loopback sample format");
    }

    HANDLE event = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    if (!event) {
      throw std::runtime_error("Cannot create audio event");
    }
    struct Event {
      HANDLE h;
      ~Event() { CloseHandle(h); }
    } cleanup{event};

    check(
        client->Initialize(
            AUDCLNT_SHAREMODE_SHARED,
            AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK,
            0,
            0,
            raw,
            nullptr),
        "Cannot initialize event-driven loopback");
    check(client->SetEventHandle(event), "Cannot bind loopback event");
    check(client->GetService(IID_PPV_ARGS(&capture)), "Cannot open capture client");

    std::array<float, 256> ring{};
    size_t offset = 0;
    Analyzer analyzer(raw->nSamplesPerSec);
    uint64_t revision = UINT64_MAX;
    double lastDefaultCheck = clockMs();
    {
      std::lock_guard<std::mutex> lock(mutex_);
      state_ = {};
      state_.state = "listening";
      state_.endpoint = id;
      state_.sampleRate = raw->nSamplesPerSec;
      state_.channels = raw->nChannels;
      state_.audio.generation = ++generation_;
    }

    check(client->Start(), "Cannot start loopback capture");
    HANDLE events[] = {stop_, event, process.get()};
    try {
      for (;;) {
        const DWORD wait = WaitForMultipleObjects(application ? 3 : 2, events, FALSE, 200);
        if (wait == WAIT_OBJECT_0 || wait == WAIT_FAILED)
          break;
        if (application && WaitForSingleObject(process.get(), 0) == WAIT_OBJECT_0) {
          state("waiting-app");
          break;
        }
        double now = clockMs();
        // Periodically verify the active default playback device so OS output
        // switches automatically trigger a clean re-attach.
        if (now - lastDefaultCheck > 500) {
          lastDefaultCheck = now;
          if (requested_ == "default") {
            ComPtr<IMMDevice> current;
            check(
                en->GetDefaultAudioEndpoint(eRender, eConsole, &current),
                "Default playback device removed");
            if (deviceId(current.Get()) != id) {
              break;
            }
          }
        }

        UINT32 size = 0;
        check(capture->GetNextPacketSize(&size), "Loopback capture interrupted");
        while (size) {
          BYTE* data = nullptr;
          UINT32 count = 0;
          DWORD flags = 0;
          UINT64 position = 0;
          UINT64 qpc = 0;
          check(
              capture->GetBuffer(&data, &count, &flags, &position, &qpc),
              "Cannot read loopback buffer");

          double peak = 0;
          double sum = 0;
          double inputPeak = 0;
          UINT32 peakIndex = 0;
          const unsigned bytes = raw->wBitsPerSample / 8;

          {
            std::lock_guard<std::mutex> lock(tuningMutex_);
            if (revision != tuningRevision_ || (flags & AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY)) {
              analyzer = Analyzer(raw->nSamplesPerSec, tuning_);
              if (revision != UINT64_MAX && revision != tuningRevision_)
                ++generation_;
              revision = tuningRevision_;
            }
          }
          const double packetEnd = clockMs();
          if (flags & AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY) {
            ring.fill(0);
            offset = 0;
            ++generation_;
          }
          for (UINT32 i = 0; i < count; ++i) {
            double mono = 0;
            if (!(flags & AUDCLNT_BUFFERFLAGS_SILENT)) {
              mono = monoSample(data + i * raw->nBlockAlign, raw->nChannels, bytes, floating, true);
            }
            analyzer.push(mono, packetEnd - double(count - i - 1) * 1000 / raw->nSamplesPerSec);
            inputPeak = std::max(inputPeak, std::abs(mono));
            if (mono > peak) {
              peak = mono;
              peakIndex = i;
            }
            sum += mono;
            ring[offset] = float(mono);
            offset = (offset + 1) % 256;
          }

          Audio a;
          a.analysis = analyzer.snapshot();
          for (size_t i = 0; i < 256; ++i) {
            a.samples[i] = ring[(offset + i) % 256];
          }
          a.envelope = peak > 0 ? std::max(0., peak - (count ? sum / count : 0)) : 0;
          a.sampleQpcMs = (flags & AUDCLNT_BUFFERFLAGS_TIMESTAMP_ERROR)
                              ? 0
                              : double(qpc) / 10000 + double(peakIndex) * 1000 / raw->nSamplesPerSec;
          a.receivedMs = clockMs();
          a.generation = generation_;
          a.sequence = ++sequence_;

          check(capture->ReleaseBuffer(count), "Cannot release loopback buffer");
          {
            std::lock_guard<std::mutex> lock(mutex_);
            state_.audio = a;
            state_.level = std::clamp(inputPeak, 0., 1.);
            state_.state = inputPeak > .0001 ? "active" : "silent";
          }
          check(capture->GetNextPacketSize(&size), "Loopback capture interrupted");
        }
      }
    } catch (...) {
      client->Stop();
      throw;
    }

    client->Stop();
    {
      std::lock_guard<std::mutex> lock(mutex_);
      state_.audio = {};
      state_.level = 0;
      state_.audio.generation = ++generation_;
    }
  }

public:
  ~Capture() {
    stop();
    CloseHandle(stop_);
  }

  void configure(const Tuning& t) {
    std::lock_guard<std::mutex> lock(tuningMutex_);
    if (t.bassLow != tuning_.bassLow || t.bassHigh != tuning_.bassHigh ||
        t.bassSensitivity != tuning_.bassSensitivity || t.transient != tuning_.transient ||
        t.adaptiveGain != tuning_.adaptiveGain || t.noiseGate != tuning_.noiseGate ||
        t.spectrumWindow != tuning_.spectrumWindow) {
      tuning_ = t;
      ++tuningRevision_;
    }
  }

  void start(const std::string& endpoint) {
    if (thread_.joinable() && requested_ == endpoint) {
      return;
    }
    stop();
    requested_ = endpoint;
    ResetEvent(stop_);
    thread_ = std::thread([this] { run(); });
  }

  void stop() {
    SetEvent(stop_);
    if (thread_.joinable()) {
      thread_.join();
    }
    std::lock_guard<std::mutex> lock(mutex_);
    state_ = {};
  }

  CaptureState snapshot() {
    std::lock_guard<std::mutex> lock(mutex_);
    return state_;
  }
};

} // namespace rhythm
