// Low-volume synthetic playback exercises Windows endpoint and process loopback.
#include "../service/native/rhythm_audio.h"
#include <mmsystem.h>
#include <cassert>
#include <chrono>
#include <iostream>
#include <vector>

namespace {
struct Playback {
  HWAVEOUT output = nullptr;
  std::vector<int16_t> pcm;
  WAVEHDR header{};

  explicit Playback(int seconds, int amplitude = 655) : pcm(size_t(seconds) * 48000 * 2) {
    WAVEFORMATEX format{WAVE_FORMAT_PCM, 2, 48000, 192000, 4, 16, 0};
    if (waveOutOpen(&output, WAVE_MAPPER, &format, 0, 0, CALLBACK_NULL) != MMSYSERR_NOERROR) {
      throw std::runtime_error("No playback endpoint");
    }
    for (size_t i = 0; i < pcm.size() / 2; ++i) {
      const double phase = std::fmod(double(i) / 48000, 1.);
      const double fade = phase < .12 ? std::sin(rhythm::pi * phase / .12) : 0;
      const auto sample =
          int16_t(amplitude * fade * std::sin(2 * rhythm::pi * (220 + 660 * phase) * phase));
      pcm[2 * i] = pcm[2 * i + 1] = sample;
    }
    header.lpData = reinterpret_cast<LPSTR>(pcm.data());
    header.dwBufferLength = DWORD(pcm.size() * sizeof(int16_t));
    const auto prepared = waveOutPrepareHeader(output, &header, sizeof(header));
    const auto started =
        prepared == MMSYSERR_NOERROR ? waveOutWrite(output, &header, sizeof(header)) : prepared;
    if (started != MMSYSERR_NOERROR) {
      if (prepared == MMSYSERR_NOERROR)
        waveOutUnprepareHeader(output, &header, sizeof(header));
      waveOutClose(output);
      throw std::runtime_error("Cannot play test signal");
    }
  }

  bool done() const { return (header.dwFlags & WHDR_DONE) != 0; }

  ~Playback() {
    waveOutReset(output);
    waveOutUnprepareHeader(output, &header, sizeof(header));
    waveOutClose(output);
  }
};

template <class Predicate>
bool until(int timeoutMs, Predicate predicate) {
  const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeoutMs);
  do {
    if (predicate())
      return true;
    Sleep(10);
  } while (std::chrono::steady_clock::now() < deadline);
  return false;
}

void verifyApplicationRestart() {
  wchar_t temp[MAX_PATH];
  wchar_t target[MAX_PATH];
  assert(GetTempPathW(MAX_PATH, temp));
  assert(GetTempFileNameW(temp, L"oar", 0, target));
  const std::wstring source = rhythm::processImage(GetCurrentProcessId());
  assert(CopyFileW(source.c_str(), target, FALSE));
  struct TestFile {
    const wchar_t* path;
    ~TestFile() { DeleteFileW(path); }
  } cleanup{target};

  rhythm::Capture capture;
  capture.start("app:" + rhythm::utf8(target));
  assert(until(2000, [&] { return capture.snapshot().state == "waiting-app"; }));
  // The parent emits a distinct signal while the selected application is absent.
  {
    Playback other(1, 3276);
    while (!other.done()) {
      const auto state = capture.snapshot();
      assert(state.state == "waiting-app" && state.level == 0 && !state.audio.sequence);
      Sleep(10);
    }
  }

  uint64_t generation = 0;
  for (int i = 0; i < 2; ++i) {
    STARTUPINFOW startup{};
    startup.cb = sizeof(startup);
    PROCESS_INFORMATION info{};
    std::wstring command = L"\"" + std::wstring(target) + L"\" 2 --play-only";
    assert(CreateProcessW(target, command.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW,
                          nullptr, nullptr, &startup, &info));
    rhythm::AudioHandle child(info.hProcess);
    CloseHandle(info.hThread);
    Playback other(2, 3276);
    bool captured = false;
    const bool finished = until(3500, [&] {
      const auto state = capture.snapshot();
      assert(state.level <= .022);
      if (state.level >= .003 && state.audio.generation > generation) {
        captured = true;
        generation = state.audio.generation;
      }
      return WaitForSingleObject(child.get(), 0) == WAIT_OBJECT_0;
    });
    assert(finished && captured);
    assert(until(2000, [&] {
      const auto state = capture.snapshot();
      return state.state == "waiting-app" && state.level == 0 && !state.audio.sequence;
    }));
  }
  capture.stop();
  std::cout << "Application source isolated playback and reconnected after the process restarted\n";
}
} // namespace

int main(int argc, char** argv) {
  const int seconds = argc > 1 ? std::stoi(argv[1]) : 6;
  const std::string mode = argc > 2 ? argv[2] : "";
  if (mode == "--play-only") {
    Playback playback(seconds);
    return until((seconds + 2) * 1000, [&] { return playback.done(); }) ? 0 : 1;
  }
  if (mode == "--reconnect") {
    verifyApplicationRestart();
    return 0;
  }
  if (seconds < 3 || seconds > 600)
    return 2;

  rhythm::Capture capture;
  capture.start(mode == "--application"
                    ? "app:" + rhythm::utf8(rhythm::processImage(GetCurrentProcessId()))
                    : "default");
  Playback playback(seconds);
  uint64_t previous = 0, generation = 0;
  std::vector<double> ages;
  double inputPeak = 0;
  while (!playback.done()) {
    const auto state = capture.snapshot();
    if (state.audio.sequence != previous) {
      previous = state.audio.sequence;
      generation = state.audio.generation;
      inputPeak = std::max(inputPeak, state.level);
      assert(state.level >= 0 && state.level <= 1);
      if (state.audio.envelope > .0001 && state.audio.sampleQpcMs > 0) {
        ages.push_back(state.audio.receivedMs - state.audio.sampleQpcMs);
      }
    }
    Sleep(5);
  }
  capture.stop();
  const auto stopped = capture.snapshot();
  const bool staleAfterStop = stopped.audio.sequence || stopped.audio.envelope || stopped.level;
  assert(inputPeak > 0);
  std::sort(ages.begin(), ages.end());
  const double p95 = ages.empty() ? -1 : ages[size_t(std::ceil(ages.size() * .95)) - 1];
  std::cout << "{\"activePackets\":" << ages.size() << ",\"generation\":" << generation
            << ",\"rawSampleToCaptureP95Ms\":" << p95 << ",\"futureTimestamps\":"
            << std::count_if(ages.begin(), ages.end(), [](double age) { return age < 0; })
            << ",\"staleAfterStop\":" << (staleAfterStop ? "true" : "false") << "}\n";
  return ages.empty() || staleAfterStop ? 1 : 0;
}
