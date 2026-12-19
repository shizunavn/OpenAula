#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>

namespace rhythm {

struct Tuning {
  double bassLow = 45;
  double bassHigh = 180;
  double bassSensitivity = 1;
  double transient = 1;
  bool adaptiveGain = true;
  double noiseGate = .003;
  int spectrumWindow = 0;
};

struct Hit {
  uint64_t id = 0;
  double atMs = 0;
  double strength = 0;
};

struct Analysis {
  bool ready = false;
  double level = 0;
  std::array<double, 4> bands{};
  std::array<Hit, 16> hits{};
  std::array<double, 16> spectrum{};
};

class Spectrum {
  static constexpr size_t size = 2048;
  static constexpr double tau = 6.283185307179586;
  unsigned rate_;
  std::array<double, size> samples_{}, real_{}, imag_{}, window_{};
  std::array<size_t, size> reversed_{};
  std::array<double, size / 2> cos_{}, sin_{};
  std::array<size_t, 17> edges_{};
  size_t offset_ = 0;
  size_t untilTransform_ = size;

public:
  std::array<double, 16> values{};
  Spectrum(unsigned rate, int window) : rate_(rate) {
    for (size_t i = 0; i < size; ++i) {
      const double phase = tau * i / (size - 1);
      window_[i] = window == 1   ? .54 - .46 * std::cos(phase)
                   : window == 2 ? .42 - .5 * std::cos(phase) + .08 * std::cos(2 * phase)
                                 : .5 - .5 * std::cos(phase);
      reversed_[i] = (reversed_[i >> 1] >> 1) | ((i & 1) * (size / 2));
    }
    for (size_t i = 0; i < cos_.size(); ++i) {
      cos_[i] = std::cos(-tau * i / size);
      sin_[i] = std::sin(-tau * i / size);
    }
    for (size_t i = 0; i < edges_.size(); ++i) {
      edges_[i] = size_t(std::clamp(std::lround(42 * std::pow(12000. / 42, i / 16.) * size / rate),
                                    1L, long(size / 2 - 1)));
    }
  }

  void push(double sample) {
    samples_[offset_] = sample;
    offset_ = (offset_ + 1) & (size - 1);
    if (--untilTransform_)
      return;
    untilTransform_ = std::max(1L, std::lround(rate_ / 50.));
    for (size_t i = 0; i < size; ++i) {
      real_[reversed_[i]] = samples_[(offset_ + i) & (size - 1)] * window_[i];
    }
    imag_.fill(0);
    for (size_t length = 2; length <= size; length *= 2) {
      const size_t half = length / 2;
      const size_t step = size / length;
      for (size_t base = 0; base < size; base += length) {
        for (size_t j = 0; j < half; ++j) {
          const size_t i = base + j;
          const size_t k = i + half;
          const double r = real_[k] * cos_[j * step] - imag_[k] * sin_[j * step];
          const double q = real_[k] * sin_[j * step] + imag_[k] * cos_[j * step];
          real_[k] = real_[i] - r;
          imag_[k] = imag_[i] - q;
          real_[i] += r;
          imag_[i] += q;
        }
      }
    }
    for (size_t i = 0; i < values.size(); ++i) {
      double peak = 0;
      for (size_t j = edges_[i]; j < std::max(edges_[i] + 1, edges_[i + 1]); ++j) {
        peak = std::max(peak, real_[j] * real_[j] + imag_[j] * imag_[j]);
      }
      values[i] = std::sqrt(peak) * (4. / size);
    }
  }
};

class Analyzer {
  unsigned rate_;
  unsigned hop_;
  unsigned frames_ = 0;
  uint64_t samples_ = 0;
  uint64_t hitId_ = 0;
  Tuning tuning_;
  std::array<double, 6> poles_{}, filters_{}, sums_{};
  double fast_ = 0;
  double slow_ = 0;
  double floor_ = 0;
  double loudness_ = 0;
  double lastHit_ = -1000;
  bool armed_ = true;
  Analysis analysis_{};
  Spectrum spectrum_;

  void addPower(int band, double sample) { sums_[band] += sample * sample; }

public:
  explicit Analyzer(unsigned rate, Tuning tuning = {})
      : rate_(rate), hop_(std::max(1L, std::lround(rate / 200.))), tuning_(tuning),
        spectrum_(rate, tuning.spectrumWindow) {
    const std::array<double, 6> hz{25, 60, 180, 2500, tuning.bassLow, tuning.bassHigh};
    for (size_t i = 0; i < hz.size(); ++i) {
      poles_[i] = 1 - std::exp(-6.283185307179586 * hz[i] / rate);
    }
  }

  void push(double sample, double atMs) {
    const double x = std::isfinite(sample) ? sample : 0;
    for (size_t i = 0; i < filters_.size(); ++i) {
      filters_[i] += (x - filters_[i]) * poles_[i];
    }
    addPower(0, filters_[1] - filters_[0]);
    addPower(1, filters_[2] - filters_[1]);
    addPower(2, filters_[3] - filters_[2]);
    addPower(3, x - filters_[3]);
    addPower(4, filters_[5] - filters_[4]);
    addPower(5, x);
    spectrum_.push(x);
    ++samples_;
    if (++frames_ != hop_)
      return;
    const double rms = std::sqrt(sums_[5] / hop_);
    const double kick = std::sqrt(sums_[4] / hop_) * tuning_.bassSensitivity;
    loudness_ += (rms - loudness_) * (rms > loudness_ ? .016 : .003);
    fast_ += (kick - fast_) * .55;
    const double score = std::max(0., fast_ - slow_) / (.012 + slow_ * .65 + floor_ * .25);
    slow_ += (kick - slow_) * .08;
    floor_ += (kick - floor_) * .006;
    const bool audible = rms >= tuning_.noiseGate && rms > .00001;
    const double gain =
        tuning_.adaptiveGain ? std::clamp(.22 / std::max(.025, loudness_), .65, 4.) : 1.;
    analysis_.ready = true;
    analysis_.level = audible ? std::min(1., std::sqrt(rms * gain)) : 0;
    for (size_t i = 0; i < analysis_.bands.size(); ++i) {
      analysis_.bands[i] = audible ? std::min(1., std::sqrt(std::sqrt(sums_[i] / hop_) * gain)) : 0;
    }
    for (size_t i = 0; i < spectrum_.values.size(); ++i) {
      analysis_.spectrum[i] = audible ? std::min(1., std::sqrt(spectrum_.values[i] * gain)) : 0;
    }
    const double threshold = .31 / tuning_.transient;
    const double elapsed = samples_ * 1000. / rate_;
    if (score < threshold * .42)
      armed_ = true;
    const double bassShare = std::sqrt(sums_[4] / hop_) / std::max(.025, rms);
    if (audible && bassShare >= .08 && armed_ && score >= threshold && elapsed - lastHit_ >= 42) {
      armed_ = false;
      lastHit_ = elapsed;
      const double share = std::min(1., kick / std::max(.03, rms));
      const double strength = std::min(1., (.48 + share * .45) * std::sqrt(score / (score + .3)));
      std::move(analysis_.hits.begin() + 1, analysis_.hits.end(), analysis_.hits.begin());
      analysis_.hits.back() = {++hitId_, atMs, strength};
    }
    frames_ = 0;
    sums_.fill(0);
  }

  const Analysis& snapshot() const { return analysis_; }
};

struct Response {
  Tuning tuning{};
  int nationStyle = 0;
  double punch = 1;
  double attackMs = 5;
  double background = .45;
  double ducking = .65;
  double trailMs = 160;
  double elasticity = .45;
  double treble = .35;
};

inline bool validResponse(const Response& r) {
  const auto range = [](double v, double low, double high) {
    return v >= low && v <= high;
  };
  return r.nationStyle >= 0 && r.nationStyle <= 2 && range(r.punch, 0, 2) &&
         range(r.attackMs, 0, 50) && range(r.background, 0, 1) && range(r.ducking, 0, 1) &&
         range(r.trailMs, 30, 500) && range(r.elasticity, 0, 1) && range(r.treble, 0, 1) &&
         range(r.tuning.bassLow, 20, 140) && range(r.tuning.bassHigh, 60, 300) &&
         r.tuning.bassHigh - r.tuning.bassLow >= 20 && range(r.tuning.bassSensitivity, .25, 4) &&
         range(r.tuning.transient, .25, 4) && range(r.tuning.noiseGate, 0, .05);
}

inline double kickPulse(double age, double strength, const Response& r, double release) {
  if (age < 0 || age > 500)
    return 0;
  const double shape = age < r.attackMs
                           ? (age + 5) / (r.attackMs + 5)
                           : std::exp(-std::max(0., age - r.attackMs) / std::max(26., release));
  return std::min(1., strength * r.punch * shape);
}

inline double kickEffect(int mode, double x, double y, const Analysis& a, const Response& r,
                         double release, double now) {
  const double distance =
      mode == 436 ? std::abs(x - .5) * 2 : std::min(1., std::hypot((x - .5) * 2, (y - .5) * .9));
  const double bass = std::max(a.bands[0], a.bands[1]);
  const double floor = bass * r.background * (r.nationStyle == 1 && mode == 435 ? .15 : .65);
  double pulse = 0;
  double wave = 0;
  for (size_t i = 0; i < a.hits.size(); ++i) {
    const auto& hit = a.hits[i];
    if (!hit.id)
      continue;
    const double age = now - hit.atMs;
    const double tail = i + 1 < a.hits.size()
                            ? std::min(release, std::max(26., (a.hits[i + 1].atMs - hit.atMs) * .6))
                            : release;
    pulse = std::max(pulse, kickPulse(age, hit.strength, r,
                                      r.nationStyle == 1 && mode == 435 ? tail * .55 : tail));
    if (mode == 436 || mode == 438 || (mode == 435 && r.nationStyle == 2)) {
      for (int layer = 0; layer < (mode == 436 ? 1 : 3); ++layer) {
        const double tailAge = age - layer * r.trailMs / 4;
        if (tailAge < 0 || tailAge > r.trailMs)
          continue;
        const double front = tailAge / (r.trailMs * .7);
        const double width = .16 + hit.strength * .13;
        wave = std::max(wave, std::max(0., 1 - std::abs(distance - front) / width) *
                                  std::min(1., hit.strength * r.punch) * (1 - tailAge / r.trailMs) /
                                  (1 + layer * .65));
      }
    }
  }
  if (mode == 437) {
    return std::min(1.,
                    floor * (1 - r.ducking * pulse) + pulse * std::max(0., 1 - distance * 2) * .85);
  }
  if (mode != 435)
    return std::min(1., floor * .3 + wave);
  const double reach = .12 + bass * .32 + pulse * (.6 + r.elasticity * .25);
  const double core = std::clamp((reach - distance) * (r.nationStyle == 1 ? 12 : 5), 0., 1.);
  const double sparkle = r.nationStyle == 2 && std::sin(x * 88 + y * 19 + now / 25) > .9
                             ? a.bands[3] * r.treble * .4
                             : 0;
  return std::min(1., core * (floor + pulse * (1 - floor)) + wave * .65 + sparkle);
}

} // namespace rhythm
