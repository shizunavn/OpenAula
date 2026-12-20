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
  double bassMotion = 0;
  double bassWeight = 0;
  double intensity = 0;
  double density = 0;
  double phase = 0;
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
  double density = 0;
  double breadth = 0;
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
    // Track changes above the bass range on each new FFT, independent of display gain.
    double rise = 0, total = 0, power = 0;
    for (size_t i = 0; i < values.size(); ++i) {
      double peak = 0;
      for (size_t j = edges_[i]; j < std::max(edges_[i] + 1, edges_[i + 1]); ++j) {
        peak = std::max(peak, real_[j] * real_[j] + imag_[j] * imag_[j]);
      }
      const double magnitude = std::sqrt(peak) * (4. / size);
      if (i >= 4) {
        rise += std::max(0., magnitude - values[i]);
        total += magnitude;
        power += magnitude * magnitude;
      }
      values[i] = magnitude;
    }
    const double change = std::clamp((rise / std::max(.00001, total) - .035) * 3.4, 0., 1.);
    density += (change - density) * (change > density ? .25 : .13);
    // Effective number of active bands. A single sustained tone contributes little.
    breadth = std::clamp((total * total / std::max(.00000001, power) - 2) / 8, 0., 1.);
  }
};

// Keep in step with BassFlux in src/keyboard/rhythmAnalysis.ts.
// Project only the bass bins of a 30 ms Hann window at 5 ms intervals.
class BassFlux {
  std::array<double, 60> window_{};
  std::array<double, 540> cos_{}, sin_{};
  std::array<double, 36> history_{};
  std::array<double, 6> bassHistory_{};
  std::array<double, 5> treble_{};
  std::array<double, 9> weights_{};
  unsigned hop_, offset_ = 0, count_ = 0;
  uint64_t step_ = 0;
  double sum_ = 0, reference_ = 0, meanFlux_ = 0;
  static double unit(double x) { return std::clamp(x, 0., 1.); }

public:
  double motion = 0;
  double weight = 0;
  BassFlux(const Tuning& tuning, unsigned hop, unsigned rate) : hop_(hop) {
    constexpr double tau = 6.283185307179586;
    for (size_t b = 0; b < 9; ++b) {
      const double hz = (b + 1) * double(rate) / (6 * hop);
      const double outside = std::max({tuning.bassLow - hz, hz - tuning.bassHigh, 0.});
      weights_[b] = unit(1 - outside / 34);
      for (size_t i = 0; i < 60; ++i) {
        const double w = (1 - std::cos(tau * i / 59)) / 30;
        const double phase = tau * (b + 1) * i / 60;
        cos_[b * 60 + i] = w * std::cos(phase);
        sin_[b * 60 + i] = w * std::sin(phase);
      }
    }
  }
  void push(double x, unsigned frame) {
    sum_ += x;
    ++count_;
    if ((frame + 1) * 10 < ((offset_ % 10) + 1) * hop_)
      return;
    window_[offset_] = sum_ / count_;
    offset_ = (offset_ + 1) % 60;
    sum_ = 0;
    count_ = 0;
  }
  double score(double rms, double high, bool audible, const Tuning& tuning) {
    double flux = 0, power = 0, lowPower = 0, body = 0;
    const size_t slot = step_ % 4;
    for (size_t b = 0; b < 9; ++b) {
      if (!weights_[b] && b >= 4)
        continue;
      double re = 0, im = 0;
      for (size_t i = 0; i < 60; ++i) {
        const double x = window_[(offset_ + i) % 60];
        re += x * cos_[b * 60 + i];
        im += x * sin_[b * 60 + i];
      }
      const double raw = std::sqrt(re * re + im * im);
      if (b < 4)
        body += raw * raw;
      const double magnitude = raw * weights_[b];
      const double past = std::max(history_[slot * 9 + b], history_[((slot + 1) % 4) * 9 + b]);
      history_[slot * 9 + b] = magnitude;
      const double rise = std::max(0., magnitude - past);
      flux += rise * rise;
      power += magnitude * magnitude;
      if (b < 3)
        lowPower += magnitude * magnitude;
    }
    reference_ += (rms - reference_) * (rms > reference_ ? .04 : .004);
    const double ref = std::max({.00001, tuning.noiseGate, reference_, rms * .6});
    // A softer kick may have no click. Compare energy below 110 Hz with 25-30 ms ago.
    const double amplitude = std::sqrt(lowPower);
    const double old = std::max(bassHistory_[step_ % 6], bassHistory_[(step_ + 1) % 6]);
    bassHistory_[step_ % 6] = amplitude;
    const double attack = (amplitude - old) / (ref * 0.34 + old * 1.08);
    treble_[step_++ % 5] = high;
    const double contrast = *std::max_element(treble_.begin(), treble_.end()) / ref;
    const double edge =
        std::max(unit((contrast - .12) * 4.5), .85 * unit(1 - meanFlux_ / (.22 * ref)));
    const double change = std::sqrt(flux);
    const double novelty = change / (ref + 1.4 * meanFlux_);
    // Preserve isolated soft attacks after a steady passage.
    const double isolated = unit(1.5 - meanFlux_ / (.035 * ref));
    meanFlux_ += (change - meanFlux_) * .025;
    const double bass = audible ? unit(std::sqrt(power) / (ref * 1.6)) : 0;
    motion += (bass - motion) * (bass > motion ? .18 : .065);
    // Short pitched notes can leak into a bass bin. Keep the body of the last
    // few hops separate from the user-selected onset band.
    const double bodyRatio = audible ? unit(std::sqrt(body) / (1.5 * ref)) : 0;
    weight += (bodyRatio - weight) * (bodyRatio > weight ? .14 : .085);
    const double confidence = std::max(isolated, unit((weight + .22 * bodyRatio - .17) / .36));
    // A bass-only drum roll has no high-frequency click to confirm its attacks.
    const double support = std::max(edge, unit(1.45 - contrast * 12));
    const double accents = novelty * (.4 + .6 * support) / (1.15 - .32 * support);
    return confidence * std::max(accents, attack * (0.1 + 0.9 * edge * edge)) *
           std::sqrt(tuning.bassSensitivity);
  }
};

class Analyzer {
  unsigned rate_;
  unsigned hop_;
  unsigned frames_ = 0;
  uint64_t samples_ = 0;
  uint64_t hitId_ = 0;
  Tuning tuning_;
  std::array<double, 4> poles_{}, filters_{};
  std::array<double, 5> sums_{};
  BassFlux flux_;
  double loudness_ = 0;
  double recent_ = 0;
  double intensity_ = 0;
  double lastHit_ = -1000;
  bool armed_ = true;
  Analysis analysis_{};
  Spectrum spectrum_;

  void addPower(int band, double sample) { sums_[band] += sample * sample; }

public:
  explicit Analyzer(unsigned rate, Tuning tuning = {})
      : rate_(rate), hop_(std::max(1L, std::lround(rate / 200.))), tuning_(tuning),
        flux_(tuning, hop_, rate), spectrum_(rate, tuning.spectrumWindow) {
    const std::array<double, 4> hz{25, 60, 180, 2500};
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
    addPower(4, x);
    flux_.push(x, frames_);
    spectrum_.push(x);
    ++samples_;
    if (++frames_ != hop_)
      return;
    const double rms = std::sqrt(sums_[4] / hop_);
    loudness_ += (rms - loudness_) * (rms > loudness_ ? .016 : .003);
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
    const double score = flux_.score(rms, std::sqrt(sums_[3] / hop_), audible, tuning_);
    analysis_.bassMotion = flux_.motion;
    analysis_.bassWeight = audible ? flux_.weight : 0;
    // Compare the current phrase with a slowly falling level reference.
    recent_ += (rms - recent_) * (rms > recent_ ? .09 : .04);
    const double relative = std::clamp(
        (recent_ / std::max({.00001, tuning_.noiseGate, loudness_}) - .45) * 1.8, 0., 1.);
    const double drive =
        audible
            ? relative * (.46 * spectrum_.breadth + .32 * spectrum_.density + .22 * flux_.weight)
            : 0;
    intensity_ += (drive - intensity_) * (drive > intensity_ ? .075 : .028);
    analysis_.intensity = audible ? intensity_ * std::min(1., relative * 2) : 0;
    analysis_.density = audible ? spectrum_.density : 0;
    if (audible) {
      analysis_.phase =
          std::fmod(analysis_.phase + (.008 + .086 * analysis_.density) * hop_ * 200. / rate_,
                    6.283185307179586);
    }
    const double threshold = .47 / tuning_.transient;
    const double elapsed = samples_ * 1000. / rate_;
    if (score < threshold * .57)
      armed_ = true;
    // Refine the initial accent as its low-frequency body develops.
    const double strength = (1 - std::exp(-2.1 * std::max(score * .5, score - .17))) *
                            std::clamp(.32 + 1.55 * flux_.weight, .32, 1.);
    if (audible && elapsed - lastHit_ <= 15) {
      auto& last = analysis_.hits.back();
      last.strength = std::max(last.strength, strength);
    }
    if (audible && armed_ && score >= threshold && elapsed - lastHit_ >= 42) {
      armed_ = false;
      lastHit_ = elapsed;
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
  const double shape =
      age < r.attackMs
          ? (age + 5) / (r.attackMs + 5)
          : std::exp(-std::max(0., age - r.attackMs - 12) / std::max(18., release * .55));
  return std::min(1., strength * r.punch * shape);
}

inline double kickEffect(int mode, double x, double y, const Analysis& a, const Response& r,
                         double release, double now) {
  const double distance =
      mode == 436 ? std::abs(x - .5) * 2 : std::min(1., std::hypot((x - .5) * 2, (y - .5) * .9));
  const double bass = mode == 435 ? a.bassMotion : std::max(a.bands[0], a.bands[1]);
  const double floor = bass * r.background * (r.nationStyle == 1 && mode == 435 ? .15 : .65);
  double pulse = 0;
  double wave = 0;
  for (size_t i = 0; i < a.hits.size(); ++i) {
    const auto& hit = a.hits[i];
    if (!hit.id)
      continue;
    const double age = now - hit.atMs;
    double tail = release;
    if (mode == 435 && i > 0 && a.hits[i - 1].id) {
      // Use the preceding gap so the latest hit can retract before another hit arrives.
      tail = std::min(tail, std::max(26., (hit.atMs - a.hits[i - 1].atMs) * .6));
    }
    if (i + 1 < a.hits.size())
      tail = std::min(tail, std::max(26., (a.hits[i + 1].atMs - hit.atMs) * .6));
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
  // Keep the kick in front. The moving background uses only the remaining headroom.
  const double weight = a.bassWeight;
  const double reach = .14 + bass * .28 + pulse * (.69 + r.elasticity * .25 + weight * .21);
  const double core = std::clamp((reach - distance) * (r.nationStyle == 1 ? 12 : 5), 0., 1.);
  const double impact = std::min(1., core * (floor + pulse * (1 - floor)) + wave * .65);
  const double spread = .29 + a.intensity * .82 + weight * .16;
  const double coverage = std::clamp((spread - distance) * 5., 0., 1.);
  const double ripple = .5 + .5 * std::cos(distance * 10 - a.phase);
  const double style = r.nationStyle == 1 ? .26 : r.nationStyle == 2 ? 1. : .8;
  const double bed = style * r.background * a.intensity * coverage * (.58 + .47 * a.intensity) *
                     (.46 + .55 * weight + ripple * (.38 + r.treble * a.density));
  const double sparkle = r.nationStyle == 2 && std::sin(x * 88 + y * 19 + a.phase * 2) > .9
                             ? a.bands[3] * r.treble * .4 * a.density
                             : 0;
  return impact + (1 - impact) * std::min(.56, bed + sparkle);
}

} // namespace rhythm
