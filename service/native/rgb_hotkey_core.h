#pragma once
#include <cctype>
#include <cstdint>
#include <sstream>
#include <string>
#include <vector>

namespace rgb_hotkey {

// Matches Win32 MOD_ALT / MOD_CONTROL / MOD_SHIFT / MOD_WIN values.
constexpr std::uint32_t kModAlt = 0x0001;
constexpr std::uint32_t kModControl = 0x0002;
constexpr std::uint32_t kModShift = 0x0004;
constexpr std::uint32_t kModWin = 0x0008;
constexpr std::uint32_t kModNoRepeat = 0x4000;

struct Binding {
  std::uint32_t modifiers = 0;
  std::uint32_t vk = 0;
  bool valid = false;
};

inline std::string to_lower_trim(std::string s) {
  auto is_space = [](unsigned char c) {
    return std::isspace(c) != 0;
  };
  while (!s.empty() && is_space(static_cast<unsigned char>(s.front()))) {
    s.erase(s.begin());
  }
  while (!s.empty() && is_space(static_cast<unsigned char>(s.back()))) {
    s.pop_back();
  }
  for (char& c : s) {
    c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
  }
  return s;
}

inline std::uint32_t parse_vk(const std::string& token) {
  if (token.size() == 1) {
    const unsigned char c = static_cast<unsigned char>(token[0]);
    if (c >= 'a' && c <= 'z')
      return static_cast<std::uint32_t>('A' + (c - 'a'));
    if (c >= '0' && c <= '9')
      return static_cast<std::uint32_t>(c);
    return 0;
  }
  if (token.size() >= 2 && token.size() <= 3 && token[0] == 'f') {
    int n = 0;
    for (std::size_t i = 1; i < token.size(); ++i) {
      if (token[i] < '0' || token[i] > '9')
        return 0;
      n = n * 10 + (token[i] - '0');
    }
    if (n >= 1 && n <= 24)
      return static_cast<std::uint32_t>(0x70 + (n - 1));
    return 0;
  }
  if (token == "space")
    return 0x20;
  if (token == "tab")
    return 0x09;
  if (token == "insert" || token == "ins")
    return 0x2D;
  if (token == "delete" || token == "del")
    return 0x2E;
  if (token == "home")
    return 0x24;
  if (token == "end")
    return 0x23;
  if (token == "pageup" || token == "pgup")
    return 0x21;
  if (token == "pagedown" || token == "pgdn")
    return 0x22;
  if (token == "pause")
    return 0x13;
  return 0;
}

inline Binding parse_binding(const std::string& combo) {
  Binding result;
  if (combo.empty() || combo.size() > 35 || combo.back() == '+')
    return result;

  std::vector<std::string> parts;
  std::stringstream ss(combo);
  std::string item;
  while (std::getline(ss, item, '+')) {
    std::string normalized = to_lower_trim(item);
    if (normalized.empty())
      return result;
    parts.push_back(normalized);
  }
  if (parts.size() < 2)
    return result;

  std::uint32_t mods = 0;
  std::uint32_t vk = 0;
  for (const auto& part : parts) {
    if (part == "ctrl" || part == "control") {
      mods |= kModControl;
    } else if (part == "alt" || part == "option") {
      mods |= kModAlt;
    } else if (part == "shift") {
      mods |= kModShift;
    } else if (part == "win" || part == "meta" || part == "super" || part == "cmd") {
      mods |= kModWin;
    } else {
      if (vk != 0)
        return Binding{}; // Multiple non-modifier keys not allowed
      vk = parse_vk(part);
      if (vk == 0)
        return Binding{};
    }
  }
  if (mods == 0 || vk == 0)
    return Binding{};
  result.modifiers = mods | kModNoRepeat;
  result.vk = vk;
  result.valid = true;
  return result;
}

} // namespace rgb_hotkey
