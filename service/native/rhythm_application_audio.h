#pragma once
#include <audioclientactivationparams.h>
#include <tlhelp32.h>
#include <wrl/implements.h>

namespace rhythm {

class AudioHandle {
  HANDLE handle_;

public:
  explicit AudioHandle(HANDLE handle) : handle_(handle) {}
  ~AudioHandle() {
    if (handle_ && handle_ != INVALID_HANDLE_VALUE)
      CloseHandle(handle_);
  }
  AudioHandle(const AudioHandle&) = delete;
  AudioHandle& operator=(const AudioHandle&) = delete;
  HANDLE get() const { return handle_; }
};

inline std::wstring processImage(DWORD pid) {
  AudioHandle process(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid));
  wchar_t name[32768];
  DWORD size = DWORD(std::size(name));
  if (!process.get() || !QueryFullProcessImageNameW(process.get(), 0, name, &size))
    return {};
  return std::wstring(name, size);
}

inline bool imageMatches(HANDLE process, const std::wstring& path) {
  if (!process)
    return false;
  wchar_t name[32768];
  DWORD size = DWORD(std::size(name));
  return QueryFullProcessImageNameW(process, 0, name, &size) &&
         CompareStringOrdinal(name, int(size), path.data(), int(path.size()), TRUE) == CSTR_EQUAL;
}

inline uint64_t processStarted(HANDLE process) {
  FILETIME created{}, exited{}, kernel{}, user{};
  if (!process || !GetProcessTimes(process, &created, &exited, &kernel, &user))
    return 0;
  return (uint64_t(created.dwHighDateTime) << 32) | created.dwLowDateTime;
}

struct AudioProcess {
  DWORD pid = 0;
  DWORD parent = 0;
  uint64_t started = 0;
  bool ambiguous = false;
};

inline AudioProcess resolveAudioProcess(const std::wstring& path) {
  AudioHandle snapshot(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0));
  if (snapshot.get() == INVALID_HANDLE_VALUE)
    return {};
  PROCESSENTRY32W item{};
  item.dwSize = sizeof(item);
  std::vector<AudioProcess> matches;
  const auto base = path.substr(path.find_last_of(L"\\/") + 1);
  if (Process32FirstW(snapshot.get(), &item)) {
    do {
      if (CompareStringOrdinal(item.szExeFile, -1, base.c_str(), -1, TRUE) != CSTR_EQUAL)
        continue;
      AudioHandle process(
          OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, item.th32ProcessID));
      const uint64_t started = processStarted(process.get());
      if (started && imageMatches(process.get(), path)) {
        matches.push_back({item.th32ProcessID, item.th32ParentProcessID, started});
      }
    } while (Process32NextW(snapshot.get(), &item));
  }
  AudioProcess root;
  for (const auto& match : matches) {
    const bool hasParent = std::any_of(matches.begin(), matches.end(), [&](const auto& other) {
      return other.pid == match.parent && other.started <= match.started;
    });
    if (!hasParent) {
      if (root.pid)
        return {0, 0, 0, true};
      root = match;
    }
  }
  return root;
}

class ProcessAudioActivation final
    : public Microsoft::WRL::RuntimeClass<
          Microsoft::WRL::RuntimeClassFlags<Microsoft::WRL::ClassicCom>,
          IActivateAudioInterfaceCompletionHandler, Microsoft::WRL::FtmBase> {
public:
  AudioHandle finished{CreateEventW(nullptr, TRUE, FALSE, nullptr)};
  Microsoft::WRL::ComPtr<IUnknown> audio;
  HRESULT result = E_FAIL;

  HRESULT STDMETHODCALLTYPE
  ActivateCompleted(IActivateAudioInterfaceAsyncOperation* operation) override {
    HRESULT activation = E_FAIL;
    const HRESULT call = operation->GetActivateResult(&activation, &audio);
    result = FAILED(call) ? call : activation;
    SetEvent(finished.get());
    return S_OK;
  }
};

inline HRESULT activateProcessAudio(DWORD pid, HANDLE stop, IAudioClient** client) {
  auto handler = Microsoft::WRL::Make<ProcessAudioActivation>();
  if (!handler || !handler->finished.get())
    return E_OUTOFMEMORY;
  AUDIOCLIENT_ACTIVATION_PARAMS params{};
  params.ActivationType = AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK;
  params.ProcessLoopbackParams.TargetProcessId = pid;
  params.ProcessLoopbackParams.ProcessLoopbackMode =
      PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE;
  PROPVARIANT activation{};
  activation.vt = VT_BLOB;
  activation.blob.cbSize = sizeof(params);
  activation.blob.pBlobData = reinterpret_cast<BYTE*>(&params);
  Microsoft::WRL::ComPtr<IActivateAudioInterfaceAsyncOperation> pending;
  HRESULT result =
      ActivateAudioInterfaceAsync(VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK, __uuidof(IAudioClient),
                                  &activation, handler.Get(), &pending);
  if (FAILED(result))
    return result;
  HANDLE handles[] = {stop, handler->finished.get()};
  if (WaitForMultipleObjects(2, handles, FALSE, 2000) != WAIT_OBJECT_0 + 1) {
    return HRESULT_FROM_WIN32(ERROR_CANCELLED);
  }
  if (FAILED(handler->result))
    return handler->result;
  return handler->audio ? handler->audio->QueryInterface(IID_PPV_ARGS(client)) : E_POINTER;
}

} // namespace rhythm
