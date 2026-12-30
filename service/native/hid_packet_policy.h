#pragma once
#include <array>
#include <algorithm>
#include <cstddef>
#include <string>

namespace hid_policy {

inline bool isBytetechPacketValid(const unsigned char* p, size_t n) {
  unsigned sum = 0;
  for (size_t i = 0; i < 64 && i < n; ++i) {
    sum += p[i];
  }
  return n >= 64 && p[0] == 9 && p[6] <= 56 && (sum & 255) == 255;
}

// Configuration commands used by OpenAula, plus volatile RGB and passive Hall.
// Firmware update, reset and calibration commands remain excluded.
inline bool isBytetechPacketAllowed(const std::array<unsigned char, 64>& p) {
  if (!isBytetechPacketValid(p.data(), p.size())) {
    return false;
  }
  const auto c = p[1];
  const auto z = p[2];
  const auto n = p[6];
  const bool config =
      ((c == 3 || c == 0x83 || c == 0x12 || c == 0x92) && z <= 2) ||
      ((c == 0x13 || c == 0x15 || c == 0x16 || c == 0x19 ||
        c == 0x93 || c == 0x95 || c == 0x96 || c == 0x99) &&
       z == 0 && n > 0) ||
      (c == 0x10 && z == 0 && n == 1 && p[7] <= 2) ||
      ((c == 0x90 || c == 0x87) && z == 0) ||
      ((c == 0x1a || c == 0x9a) && z <= 2) ||
      (c == 5 && z == 0) ||
      (z == 34 && ((c == 0x84 && n == 0) || (c == 4 && n == 1 && p[7] <= 1))) ||
      ((c == 4 || c == 0x84) &&
       (z == 1 || z == 6 || z == 17 || z == 19 || z == 21 ||
        z == 23 || z == 24 || z == 25 || z == 29 || z == 30)) ||
      ((c == 6 || c == 0x86) && z == 0) ||
      (c == 0x82 && (z == 1 || z == 2 || z == 3 || z == 4 || z == 6 || z == 8 || z == 9 ||
                     (n == 0 && (z == 10 || z == 13 || z == 15))));
  return config ||
         (p[1] == 8 && (p[2] == 1 || (p[2] == 2 && p[6] == 3))) ||
         (p[1] == 0x98 && p[2] == 1 && p[6] > 0 && p[6] <= 18 && p[6] % 2 == 0);
}

inline bool isXsydPacketValid(const unsigned char* p, size_t n) {
  return n >= 64 && p[0] == 0x5c;
}

using HpReport = std::array<unsigned char, 64>;

// Background service owns only verified WIN60 SE telemetry and volatile RGB.
// Return the number of echoed bytes to match, or zero for a rejected command.
inline size_t hpExpectedEcho(const HpReport& p) {
  const auto zeroFrom = [&p](size_t index) {
    return std::all_of(p.begin() + index, p.end(), [](auto byte) { return byte == 0; });
  };
  if (p[0] != 0) {
    return 0;
  }
  if (p[1] == 1 && p[2] == 1 && zeroFrom(3)) {
    return 3;
  }
  if (p[1] == 4 && (p[2] == 4 || p[2] == 8 || p[2] == 10) && p[3] < 5 && p[4] == 255 &&
      zeroFrom(5)) {
    return 6;
  }
  if (p[1] == 5 && p[2] == 1 && zeroFrom(3)) {
    return 3;
  }
  if (p[1] == 5 && p[2] == 2 && p[3] == 0 && p[4] < 5 && zeroFrom(5)) {
    return 5;
  }
  if (p[1] == 6 && p[2] == 1 && zeroFrom(3)) {
    return 5;
  }
  if (p[1] == 6 && p[2] == 6 && p[3] == 0 && p[4] <= 1 && p[5] == 4 && p[6] >= 1 && p[6] <= 4 &&
      zeroFrom(p[4] == 0   ? 7
               : p[6] == 4 ? 31
                           : 64)) {
    return 4;
  }
  return 0;
}

inline bool hpVerifiedApplication(const HpReport& p) {
  const std::array<unsigned char, 11> header{0, 1, 1, 2, 4, 1, 4, 64, 0, 0, 0};
  return std::equal(header.begin(), header.end(), p.begin()) && (p[43] == 1 || p[43] == 2) &&
         p[44] == 0 && p[45] == 1 && p[46] == 0 && p[47] == 1 && p[49] == 5 && p[50] == 14;
}

}  // namespace hid_policy

inline bool valid(const unsigned char* p, size_t n) {
  return hid_policy::isBytetechPacketValid(p, n);
}

inline bool allowed(const std::array<unsigned char, 64>& p) {
  return hid_policy::isBytetechPacketAllowed(p);
}

inline bool parseHexPacketBytes(const std::string& text, std::array<unsigned char, 64>& request) {
  if (text.size() != 128) {
    return false;
  }
  auto digit = [](char c) {
    return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : -1;
  };
  for (size_t i = 0; i < 64; ++i) {
    int a = digit(text[i * 2]);
    int b = digit(text[i * 2 + 1]);
    if (a < 0 || b < 0) {
      return false;
    }
    request[i] = static_cast<unsigned char>(a * 16 + b);
  }
  return true;
}

inline bool parseHexPacket(const std::string& text, std::array<unsigned char, 64>& request) {
  return parseHexPacketBytes(text, request) && allowed(request);
}
