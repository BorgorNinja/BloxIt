// BloxIt native simulation core (header-only, zero dependencies beyond the
// C++17 standard library).
//
// This is the C++ mirror of js/sim.js: same materials, same constants, same
// cellular rules (liquids flow & level, powders pile, gases rise/diffuse/
// dissipate, fire spreads over fuel, lava+water -> stone+steam, heat
// conduction), same rigid-body model (sphere/box/capsule, mass, friction,
// restitution, springs, sleeping, Archimedes buoyancy sampled from the
// grid, fluid drag), plus pooled particles and verlet ropes.
//
// Build: g++ -O2 -std=c++17 -o bloxit-native native/src/main.cpp
// No SDL, no OpenGL, no external physics engine — a plain
// `g++ -O2 -std=c++17 -Wall -Wextra -pthread` builds it anywhere, which is
// exactly what the GitHub Actions Linux job does. The grid serialisation
// format (bloxit-grid-1) is shared with the JS engine.
#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <functional>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace bloxit {

// ------------------------------------------------------------------ Vec3
struct Vec3 {
  float x = 0, y = 0, z = 0;
  Vec3() = default;
  Vec3(float x_, float y_, float z_) : x(x_), y(y_), z(z_) {}
  Vec3 operator+(const Vec3& o) const { return {x + o.x, y + o.y, z + o.z}; }
  Vec3 operator-(const Vec3& o) const { return {x - o.x, y - o.y, z - o.z}; }
  Vec3 operator*(float s) const { return {x * s, y * s, z * s}; }
  Vec3 operator-() const { return {-x, -y, -z}; }
  Vec3& operator+=(const Vec3& o) { x += o.x; y += o.y; z += o.z; return *this; }
  Vec3& operator-=(const Vec3& o) { x -= o.x; y -= o.y; z -= o.z; return *this; }
  float dot(const Vec3& o) const { return x * o.x + y * o.y + z * o.z; }
  Vec3 cross(const Vec3& o) const { return {y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x}; }
  float length() const { return std::sqrt(x * x + y * y + z * z); }
  float lengthSq() const { return x * x + y * y + z * z; }
  Vec3 normalized() const { float l = length(); return l > 1e-9f ? (*this) * (1.0f / l) : Vec3{0, 1, 0}; }
  float& operator[](int i) { return i == 0 ? x : (i == 1 ? y : z); }
  float operator[](int i) const { return i == 0 ? x : (i == 1 ? y : z); }
};

inline Vec3 v3(float x, float y, float z) { return Vec3(x, y, z); }
inline float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }

// ------------------------------------------------------------- Materials
enum Cell : uint8_t {
  Empty = 0, Solid = 1, Wood = 2, Water = 3, Lava = 4,
  Gas = 5, Fire = 6, Ice = 7, Sand = 8, CellCount = 9
};

struct Material {
  const char* name;
  float density;   // kg/m^3-like (water 1000)
  float temp;      // default temperature
  bool solid = false, liquid = false, gas = false, powder = false, flammable = false;
  int dispersion = 4;  // liquid sideways flow range per step
  float life = 0;      // gas/fire default lifetime in steps
  float fuel = 0;      // wood -> fire lifetime
  float ignition = 520;
};

inline const std::array<Material, CellCount>& materials() {
  static const std::array<Material, CellCount> M = {{
      {"Empty", 0, 20, false, false, false, false, false, 4, 0, 0, 520},
      {"Stone", 2400, 20, true, false, false, false, false, 4, 0, 0, 520},
      {"Wood", 600, 20, true, false, false, false, true, 4, 0, 240, 520},
      {"Water", 1000, 20, false, true, false, false, false, 6, 0, 0, 520},
      {"Lava", 2600, 1100, false, true, false, false, false, 3, 0, 0, 520},
      {"Gas", 1.2f, 40, false, false, true, false, false, 4, 360, 0, 520},
      {"Fire", 0.6f, 900, false, false, true, false, false, 4, 40, 0, 520},
      {"Ice", 917, -5, true, false, false, false, false, 4, 0, 0, 520},
      {"Sand", 1600, 20, false, false, false, true, false, 4, 0, 0, 520},
  }};
  return M;
}
inline const Material& materialOf(Cell c) { return materials()[static_cast<size_t>(c)]; }

// ------------------------------------------------------------------- RNG
// Deterministic LCG (same family the JS tests seed) so native runs are
// reproducible: a headless demo always pours the same waterfall.
struct Rng {
  uint32_t state = 123456789u;
  explicit Rng(uint32_t seed = 123456789u) : state(seed ? seed : 1u) {}
  float next() {
    state = state * 1664525u + 1013904223u;
    return static_cast<float>((state >> 8) & 0xFFFFFFu) * (1.0f / 16777216.0f);
  }
  int range(int n) { return n <= 0 ? 0 : static_cast<int>(next() * static_cast<float>(n)); }
};

// ------------------------------------------------------------------ Grid
struct FluidSample {
  Cell type = Empty;
  float density = 0, temp = 20, life = 0;
  bool liquid = false, gas = false, solid = false;
};

class Grid {
 public:
  int w, h, d;
  float cellSize = 1.0f;
  Vec3 origin{0, 0, 0};       // world pos of cell (0,0,0)'s min corner
  Vec3 wind{0, 0, 0};
  float ambientTemp = 20.0f;
  Rng rng;
  std::vector<uint8_t> type;
  std::vector<float> temp, life;
  std::vector<uint32_t> frameStamp;
  uint32_t stepCount = 0;

  Grid(int w_, int h_, int d_, const Vec3& origin_ = Vec3{}, float cellSize_ = 1.0f, uint32_t seed = 123456789u)
      : w(std::max(1, w_)), h(std::max(1, h_)), d(std::max(1, d_)), cellSize(cellSize_), origin(origin_), rng(seed) {
    size_t n = static_cast<size_t>(w) * h * d;
    type.assign(n, Empty);
    temp.assign(n, ambientTemp);
    life.assign(n, 0.0f);
    frameStamp.assign(n, 0);
  }

  size_t idx(int x, int y, int z) const { return static_cast<size_t>(x + w * (y + h * z)); }
  bool inBounds(int x, int y, int z) const { return x >= 0 && y >= 0 && z >= 0 && x < w && y < h && z < d; }
  Cell getType(int x, int y, int z) const { return inBounds(x, y, z) ? static_cast<Cell>(type[idx(x, y, z)]) : Solid; }
  bool passable(int x, int y, int z) const {
    if (!inBounds(x, y, z)) return false;
    Cell t = static_cast<Cell>(type[idx(x, y, z)]);
    return t == Empty || t == Gas || t == Fire;
  }
  float getTemp(int x, int y, int z) const { return inBounds(x, y, z) ? temp[idx(x, y, z)] : ambientTemp; }

  bool set(int x, int y, int z, Cell t, float tempOverride = 1e30f, float lifeOverride = 1e30f) {
    if (!inBounds(x, y, z)) return false;
    size_t i = idx(x, y, z);
    const Material& m = materialOf(t);
    type[i] = static_cast<uint8_t>(t);
    temp[i] = tempOverride > 1e29f ? (t == Empty ? ambientTemp : m.temp) : tempOverride;
    life[i] = lifeOverride > 1e29f ? m.life : lifeOverride;
    frameStamp[i] = stepCount;
    return true;
  }
  bool clearCell(int x, int y, int z) { return set(x, y, z, Empty); }

  // Inclusive box fill; hollow=true fills only the shell (tank walls).
  int fillBox(int x0, int y0, int z0, int x1, int y1, int z1, Cell t, bool hollow = false,
              float tempOverride = 1e30f, float lifeOverride = 1e30f) {
    int written = 0;
    int xa = std::min(x0, x1), xb = std::max(x0, x1);
    int ya = std::min(y0, y1), yb = std::max(y0, y1);
    int za = std::min(z0, z1), zb = std::max(z0, z1);
    for (int z = za; z <= zb; z++)
      for (int y = ya; y <= yb; y++)
        for (int x = xa; x <= xb; x++) {
          if (hollow) {
            bool shell = x == xa || x == xb || y == ya || y == yb || z == za || z == zb;
            if (!shell) continue;
          }
          if (set(x, y, z, t, tempOverride, lifeOverride)) written++;
        }
    return written;
  }

  // World <-> cell (cell centres: origin + (i+0.5)*cellSize)
  void worldToCell(const Vec3& p, int& x, int& y, int& z) const {
    x = static_cast<int>(std::floor((p.x - origin.x) / cellSize));
    y = static_cast<int>(std::floor((p.y - origin.y) / cellSize));
    z = static_cast<int>(std::floor((p.z - origin.z) / cellSize));
  }
  Vec3 cellToWorld(int x, int y, int z) const {
    return {origin.x + (x + 0.5f) * cellSize, origin.y + (y + 0.5f) * cellSize, origin.z + (z + 0.5f) * cellSize};
  }
  FluidSample sampleAt(const Vec3& p) const {
    int x, y, z;
    worldToCell(p, x, y, z);
    FluidSample s;
    if (!inBounds(x, y, z)) { s.type = Solid; s.density = 2400; s.solid = true; s.temp = ambientTemp; return s; }
    size_t i = idx(x, y, z);
    s.type = static_cast<Cell>(type[i]);
    const Material& m = materialOf(s.type);
    s.density = m.density; s.temp = temp[i]; s.life = life[i];
    s.liquid = m.liquid; s.gas = m.gas; s.solid = m.solid;
    return s;
  }
  // Highest solid top (world Y) in a column scanning down from fromWorldY.
  bool topSolidAt(float wx, float wz, float fromWorldY, float& outTop) const {
    int cx = static_cast<int>(std::floor((wx - origin.x) / cellSize));
    int cz = static_cast<int>(std::floor((wz - origin.z) / cellSize));
    if (cx < 0 || cz < 0 || cx >= w || cz >= d) return false;
    int topCell = static_cast<int>(std::floor((fromWorldY - origin.y) / cellSize));
    if (topCell >= h) topCell = h - 1;
    for (int y = topCell; y >= 0; y--) {
      Cell t = static_cast<Cell>(type[idx(cx, y, cz)]);
      if (t == Solid || t == Wood || t == Ice) { outTop = origin.y + (y + 1) * cellSize; return true; }
    }
    return false;
  }
  int count(Cell t) const {
    int n = 0;
    for (uint8_t v : type) if (v == static_cast<uint8_t>(t)) n++;
    return n;
  }
  std::array<int, CellCount> counts() const {
    std::array<int, CellCount> out{};
    out.fill(0);
    for (uint8_t v : type) out[v]++;
    return out;
  }

  void step(float dt = 1.0f / 60.0f);

 private:
  void moveCell(int ax, int ay, int az, int bx, int by, int bz) {
    size_t ai = idx(ax, ay, az), bi = idx(bx, by, bz);
    type[bi] = type[ai]; temp[bi] = temp[ai]; life[bi] = life[ai];
    type[ai] = Empty; temp[ai] = ambientTemp; life[ai] = 0;
    frameStamp[ai] = frameStamp[bi] = stepCount;
  }
  // Move into a gas cell by swapping (gas bubbles to the source instead of
  // being destroyed) — mirrors gridMoveOrSwap in js/sim.js.
  void moveOrSwapCell(int ax, int ay, int az, int bx, int by, int bz) {
    Cell dt = static_cast<Cell>(type[idx(bx, by, bz)]);
    if (dt == Gas) swapCells(ax, ay, az, bx, by, bz);
    else moveCell(ax, ay, az, bx, by, bz);
  }
  void swapCells(int ax, int ay, int az, int bx, int by, int bz) {
    size_t ai = idx(ax, ay, az), bi = idx(bx, by, bz);
    std::swap(type[ai], type[bi]); std::swap(temp[ai], temp[bi]); std::swap(life[ai], life[bi]);
    frameStamp[ai] = frameStamp[bi] = stepCount;
  }
  void randSide(int& sx, int& sz) {
    static const int dirs[4][2] = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};
    const int* d = dirs[rng.range(4)];
    sx = d[0]; sz = d[1];
  }
};

inline void Grid::step(float /*dt*/) {
  stepCount++;
  const uint32_t stamp = stepCount;
  static const int DIRS[6][3] = {{1,0,0},{-1,0,0},{0,1,0},{0,-1,0},{0,0,1},{0,0,-1}};

  // --- heat conduction (in place, small factor = stable) ---
  for (int z = 0; z < d; z++) for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
    size_t i = idx(x, y, z);
    if (type[i] == Empty) continue;
    float sum = 0; int cnt = 0;
    if (x > 0) { sum += temp[idx(x-1,y,z)]; cnt++; }
    if (x < w-1) { sum += temp[idx(x+1,y,z)]; cnt++; }
    if (y > 0) { sum += temp[idx(x,y-1,z)]; cnt++; }
    if (y < h-1) { sum += temp[idx(x,y+1,z)]; cnt++; }
    if (z > 0) { sum += temp[idx(x,y,z-1)]; cnt++; }
    if (z < d-1) { sum += temp[idx(x,y,z+1)]; cnt++; }
    if (cnt) temp[i] += (sum / cnt - temp[i]) * 0.06f;
  }

  // --- reactions & lifetimes ---
  for (int z = 0; z < d; z++) for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
    size_t i = idx(x, y, z);
    Cell t = static_cast<Cell>(type[i]);
    if (t == Empty || t == Solid || t == Sand) continue;
    float tp = temp[i];
    if (t == Water) {
      if (tp <= 0) set(x, y, z, Ice);
      else if (tp >= 100 && rng.next() < 0.25f) set(x, y, z, Gas, 110, 260);
      continue;
    }
    if (t == Ice) { if (tp > 3 && rng.next() < 0.3f) set(x, y, z, Water, 1); continue; }
    if (t == Wood) {
      if (tp >= materialOf(Wood).ignition) set(x, y, z, Fire, 900, materialOf(Wood).fuel);
      continue;
    }
    if (t == Gas) {
      life[i] -= 1;
      if (tp > ambientTemp) temp[i] += (ambientTemp - tp) * 0.08f;
      if (life[i] <= 0) set(x, y, z, Empty);
      continue;
    }
    if (t == Fire) {
      life[i] -= 1;
      bool extinguished = false;
      for (auto& dd : DIRS) {
        int nx = x + dd[0], ny = y + dd[1], nz = z + dd[2];
        if (!inBounds(nx, ny, nz)) continue;
        size_t ni = idx(nx, ny, nz);
        Cell nt = static_cast<Cell>(type[ni]);
        if (nt == Wood) {
          temp[ni] += 170;
          if (temp[ni] >= materialOf(Wood).ignition) set(nx, ny, nz, Fire, 900, materialOf(Wood).fuel);
        } else if (nt == Water) {
          set(x, y, z, Gas, 120, 300); extinguished = true; break;
        }
      }
      if (!extinguished && life[i] <= 0) set(x, y, z, rng.next() < 0.45f ? Gas : Empty, 90, 240);
      continue;
    }
    if (t == Lava) {
      for (auto& dd : DIRS) {
        int nx = x + dd[0], ny = y + dd[1], nz = z + dd[2];
        if (!inBounds(nx, ny, nz)) continue;
        size_t ni = idx(nx, ny, nz);
        Cell nt = static_cast<Cell>(type[ni]);
        if (nt == Water) {
          set(x, y, z, Solid);
          set(nx, ny, nz, Gas, 130, 320);
          break;
        } else if (nt == Wood && rng.next() < 0.12f) {
          temp[ni] = std::max(temp[ni], 800.0f);
        }
      }
      continue;
    }
  }

  // --- movement pass 1: liquids + powders, bottom-up ---
  for (int z = 0; z < d; z++) for (int y = h - 1; y >= 0; y--) for (int x = 0; x < w; x++) {
    size_t i = idx(x, y, z);
    Cell t = static_cast<Cell>(type[i]);
    if (frameStamp[i] == stamp) continue;
    const Material& mat = materialOf(t);
    if (mat.liquid) {
      if (y > 0) {
        Cell bt = static_cast<Cell>(type[idx(x, y - 1, z)]);
        if (bt == Empty || bt == Fire) { moveCell(x, y, z, x, y - 1, z); continue; }
        if (bt == Gas) { swapCells(x, y, z, x, y - 1, z); continue; }
      }
      int sx, sz; randSide(sx, sz);
      bool moved = false;
      for (int tr = 0; tr < 2 && !moved; tr++) {
        int dx = tr ? -sx : sx, dz = tr ? -sz : sz;
        if (y > 0 && inBounds(x + dx, y, z + dz) && passable(x + dx, y, z + dz) &&
            passable(x + dx, y - 1, z + dz)) {
          moveOrSwapCell(x, y, z, x + dx, y - 1, z + dz); moved = true;
        }
      }
      if (moved) continue;
      // sideways dispersion (pressure/levelling): scan for a supported landing
      int dirx = sx, dirz = sz;
      if (wind.x > 0.3f && dirx == 0) dirx = 1;
      else if (wind.x < -0.3f && dirx == 0) dirx = -1;
      int disp = mat.dispersion;
      int cx = x, cz = z, run = 0;
      bool landed = false;
      while (run < disp) {
        int tx = cx + dirx, tz = cz + dirz;
        if (!inBounds(tx, y, tz) || !passable(tx, y, tz)) break;
        cx = tx; cz = tz; run++;
        if (y == 0) break;
        Cell below = static_cast<Cell>(type[idx(cx, y - 1, cz)]);
        const Material& bm = materialOf(below);
        if (bm.solid || bm.liquid || bm.powder) { landed = true; break; }
      }
      if (landed && (cx != x || cz != z)) { moveOrSwapCell(x, y, z, cx, y, cz); continue; }
      if (run > 0 && inBounds(x + dirx, y, z + dirz) && passable(x + dirx, y, z + dirz))
        moveOrSwapCell(x, y, z, x + dirx, y, z + dirz);
      continue;
    }
    if (mat.powder) {
      if (y > 0) {
        Cell pt = static_cast<Cell>(type[idx(x, y - 1, z)]);
        if (pt == Empty || pt == Fire) { moveCell(x, y, z, x, y - 1, z); continue; }
        if (pt == Water || pt == Lava || pt == Gas) { swapCells(x, y, z, x, y - 1, z); continue; }
      }
      int sx, sz; randSide(sx, sz);
      for (int tr = 0; tr < 2; tr++) {
        int dx = tr ? -sx : sx, dz = tr ? -sz : sz;
        if (y <= 0 || !inBounds(x + dx, y, z + dz)) continue;
        Cell dHere = static_cast<Cell>(type[idx(x + dx, y, z + dz)]);
        Cell dBelow = static_cast<Cell>(type[idx(x + dx, y - 1, z + dz)]);
        bool belowOk = dBelow == Empty || dBelow == Water || dBelow == Lava || dBelow == Gas;
        bool hereOk = dHere == Empty || dHere == Gas || dHere == Fire || dHere == Water || dHere == Lava;
        if (belowOk && hereOk) {
          if (dHere == Water || dHere == Lava) swapCells(x, y, z, x + dx, y - 1, z + dz);
          else moveOrSwapCell(x, y, z, x + dx, y - 1, z + dz);
          break;
        }
      }
      continue;
    }
  }

  // --- movement pass 2: gases, top-down (fire anchors to fuel) ---
  for (int z = 0; z < d; z++) for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
    size_t i = idx(x, y, z);
    Cell t = static_cast<Cell>(type[i]);
    if (frameStamp[i] == stamp) continue;
    if (!materialOf(t).gas) continue;
    if (t == Fire) {
      if (y < h - 1 && type[idx(x, y + 1, z)] == Empty && rng.next() < 0.06f) {
        size_t ti = idx(x, y + 1, z);
        type[ti] = Fire; temp[ti] = 750; life[ti] = life[i] * 0.55f; frameStamp[ti] = stamp;
      } else if (rng.next() < 0.02f) {
        int sx, sz; randSide(sx, sz);
        if (inBounds(x + sx, y, z + sz) && type[idx(x + sx, y, z + sz)] == Empty) {
          size_t ei = idx(x + sx, y, z + sz);
          type[ei] = Fire; temp[ei] = 700; life[ei] = life[i] * 0.5f; frameStamp[ei] = stamp;
        }
      }
      continue;
    }
    // wind advection
    if ((wind.x != 0 || wind.z != 0)) {
      int wx = wind.x > 0 ? 1 : (wind.x < 0 ? -1 : 0);
      int wz = wind.z > 0 ? 1 : (wind.z < 0 ? -1 : 0);
      float strength = std::abs(wx ? wind.x : wind.z);
      if ((wx == 0 || wz == 0) && rng.next() < strength * 0.7f &&
          inBounds(x + wx, y, z + wz) && passable(x + wx, y, z + wz)) {
        moveOrSwapCell(x, y, z, x + wx, y, z + wz); continue;
      }
    }
    // rise (swap with water = bubble up)
    if (y < h - 1) {
      Cell at = static_cast<Cell>(type[idx(x, y + 1, z)]);
      if (at == Empty) { moveCell(x, y, z, x, y + 1, z); continue; }
      if (at == Water) { swapCells(x, y, z, x, y + 1, z); continue; }
    }
    // diagonal rise
    int sx, sz; randSide(sx, sz);
    bool moved = false;
    if (y < h - 1) {
      for (int tr = 0; tr < 2 && !moved; tr++) {
        int dx = tr ? -sx : sx, dz = tr ? -sz : sz;
        if (inBounds(x + dx, y, z + dz) && passable(x + dx, y, z + dz) &&
            inBounds(x + dx, y + 1, z + dz) && type[idx(x + dx, y + 1, z + dz)] == Empty) {
          moveOrSwapCell(x, y, z, x + dx, y + 1, z + dz); moved = true;
        }
      }
      if (moved) continue;
    }
    // sideways diffusion
    int dx2, dz2; randSide(dx2, dz2);
    if (inBounds(x + dx2, y, z + dz2) && passable(x + dx2, y, z + dz2))
      moveOrSwapCell(x, y, z, x + dx2, y, z + dz2);
  }
}

// ------------------------------------------------------------ Rigid bodies
struct Body;
struct ContactInfo {
  Body* a = nullptr; Body* b = nullptr;
  Vec3 normal;      // a -> b
  Vec3 point;
  float penetration = 0, relativeSpeed = 0, impulse = 0;
};

struct Body {
  int id = 0;
  std::string name = "Body";
  enum Shape { Sphere, Box, Capsule } shape = Box;
  float radius = 1.0f;
  float length = 0.0f;              // capsule cylinder part length
  Vec3 size{2, 2, 2};               // box full dimensions
  Vec3 position{0, 5, 0}, prevPosition{0, 5, 0}, velocity{0, 0, 0}, angularVelocity{0, 0, 0};
  float yaw = 0, yawVelocity = 0;
  bool anchored = false;
  float friction = 0.4f, restitution = 0.2f;
  float linearDamping = 0.01f, angularDamping = 0.4f;
  float buoyancyScale = 1.0f, fluidDrag = 4.5f;
  bool collideGrid = true, affectByWind = false;
  bool grounded = false, sleeping = false;
  float mass = 0, invMass = 0, density = 1000, volume = 0;
  float sleepTimer = 0;
  float fluidSmooth = 0;  // smoothed submerged fraction (anti-porpoising)
  Vec3 force{0, 0, 0};
  std::string userData;
  std::function<void(Body&, Body&, const ContactInfo&)> onContact;
};

inline Vec3 bodySizeOf(const Body& b) {
  if (b.shape == Body::Sphere) return {b.radius * 2, b.radius * 2, b.radius * 2};
  if (b.shape == Body::Capsule) return {b.radius * 2, b.length + b.radius * 2, b.radius * 2};
  return b.size;
}
inline float bodyVolumeOf(const Body& b) {
  if (b.shape == Body::Sphere) return 4.0f / 3.0f * 3.14159265f * b.radius * b.radius * b.radius;
  if (b.shape == Body::Capsule)
    return 3.14159265f * b.radius * b.radius * b.length + 4.0f / 3.0f * 3.14159265f * b.radius * b.radius * b.radius;
  Vec3 s = bodySizeOf(b);
  return s.x * s.y * s.z;
}
struct AABB { Vec3 min, max, size, center; };
inline AABB bodyAABB(const Body& b) {
  Vec3 s = bodySizeOf(b), p = b.position;
  float c = std::cos(b.yaw), sn = std::sin(b.yaw);
  float hx = s.x / 2, hy = s.y / 2, hz = s.z / 2;
  float ex = std::abs(hx * c) + std::abs(hz * sn);
  float ez = std::abs(hx * sn) + std::abs(hz * c);
  AABB out;
  out.min = {p.x - ex, p.y - hy, p.z - ez};
  out.max = {p.x + ex, p.y + hy, p.z + ez};
  out.size = {ex * 2, s.y, ez * 2};
  out.center = p;
  return out;
}

struct Spring {
  Body* a = nullptr; Body* b = nullptr;
  float restLength = 4, stiffness = 60, damping = 4;
  bool broken = false;
};

// --------------------------------------------------------------- Particles
struct Particle {
  Vec3 position, velocity;
  float life = 0, maxLife = 1, size = 0.25f;
  std::array<float, 3> color{255, 180, 60};
  float gravityFactor = 0.6f, drag = 0.4f;
  bool dead = false;
};

class Particles {
 public:
  std::vector<Particle> list;
  size_t maxParticles;
  float time = 0;
  Rng rng;
  explicit Particles(size_t max_ = 1000, uint32_t seed = 987654321u) : maxParticles(max_), rng(seed) {}

  int emit(const Vec3& pos, const Vec3& vel, int count = 1, float spread = 2, float life = 1.2f,
           const std::array<float, 3>& color = {255, 180, 60}, float gravityFactor = 0.6f,
           float drag = 0.4f, float size = 0.25f, float area = 0) {
    int emitted = 0;
    for (int k = 0; k < count; k++) {
      if (list.size() >= maxParticles) break;
      Particle p;
      p.position = {pos.x + (rng.next() - 0.5f) * area, pos.y + (rng.next() - 0.5f) * area, pos.z + (rng.next() - 0.5f) * area};
      p.velocity = {vel.x + (rng.next() - 0.5f) * spread, vel.y + (rng.next() - 0.5f) * spread, vel.z + (rng.next() - 0.5f) * spread};
      p.life = p.maxLife = life * (0.6f + rng.next() * 0.7f);
      p.color = color; p.gravityFactor = gravityFactor; p.drag = drag; p.size = size;
      list.push_back(p);
      emitted++;
    }
    return emitted;
  }
  void step(float dt, class World& world);
  void clear() { list.clear(); }
};

// ------------------------------------------------------------- Verlet rope
struct VerletPoint { Vec3 position, prev; bool pinned = false; };
struct VerletConstraint { int a = 0, b = 0; float rest = 1; };

struct Rope {
  std::vector<VerletPoint> points;
  std::vector<VerletConstraint> constraints;
  int iterations = 4;
  void step(float dt, float gravity, const Grid* grid = nullptr, bool hasFloor = false, float floorY = 0) {
    if (dt <= 0) return;
    dt = std::min(dt, 0.033f);
    for (auto& p : points) {
      if (p.pinned) { p.prev = p.position; continue; }
      Vec3 v = p.position - p.prev;
      p.prev = p.position;
      p.position += v * 0.985f;
      p.position.y -= gravity * dt * dt;
    }
    for (int it = 0; it < iterations; it++) {
      for (auto& c : constraints) {
        VerletPoint& a = points[c.a];
        VerletPoint& b = points[c.b];
        Vec3 d = b.position - a.position;
        float dist = d.length();
        if (dist < 1e-9f) continue;
        float diff = (dist - c.rest) / dist;
        float wa = a.pinned ? 0 : 1, wb = b.pinned ? 0 : 1, ws = wa + wb;
        if (!ws) continue;
        a.position += d * (diff * wa / ws);
        b.position -= d * (diff * wb / ws);
      }
      for (auto& p : points) {
        if (p.pinned) continue;
        if (hasFloor && p.position.y < floorY) { p.position.y = floorY; p.prev.y = floorY; }
        if (grid) {
          int cx, cy, cz;
          grid->worldToCell(p.position, cx, cy, cz);
          Cell t = grid->getType(cx, cy, cz);
          if (t == Solid || t == Wood || t == Ice) {
            float top;
            if (grid->topSolidAt(p.position.x, p.position.z, p.position.y + grid->cellSize, top))
              p.position.y = std::max(p.position.y, top + 0.05f);
          }
        }
      }
    }
  }
};

inline Rope makeRope(const Vec3& start, const Vec3& end, int segments, bool pinBoth, float sag = 0,
                     bool hasSegmentLength = false, float segmentLength = 0) {
  Rope rope;
  segments = std::max(1, segments);
  float total = (end - start).length();
  float link = hasSegmentLength ? segmentLength : total / segments;
  for (int i = 0; i <= segments; i++) {
    float f = static_cast<float>(i) / segments;
    Vec3 pos{start.x + (end.x - start.x) * f,
             start.y + (end.y - start.y) * f - std::sin(f * 3.14159265f) * sag,
             start.z + (end.z - start.z) * f};
    VerletPoint p; p.position = pos; p.prev = pos;
    p.pinned = (i == 0) || (pinBoth && i == segments);
    rope.points.push_back(p);
    if (i > 0) rope.constraints.push_back({i - 1, i, link});
  }
  return rope;
}

// ------------------------------------------------------------------ World
struct BodyParams {
  std::string name;
  Body::Shape shape = Body::Box;
  Vec3 size{2, 2, 2};
  float radius = 1, length = 0;
  bool hasRadius = false, hasLength = false;
  Vec3 position{0, 5, 0}, velocity{0, 0, 0}, angularVelocity{0, 0, 0};
  float yaw = 0;
  bool anchored = false;
  float friction = 0.4f, restitution = 0.2f;
  float linearDamping = 0.01f, angularDamping = 0.4f;
  float buoyancyScale = 1, fluidDrag = 4.5f;
  bool hasDensity = false, hasMass = false;
  float density = 1000, mass = 0;
  bool collideGrid = true, affectByWind = false;
  std::string userData;
  std::function<void(Body&, Body&, const ContactInfo&)> onContact;
};

struct FluidInfo { float submerged = 0, density = 0, temp = 20; bool any = false; };

class World {
 public:
  float gravity = 60.0f;
  Vec3 wind{0, 0, 0};
  Grid* grid = nullptr;
  float time = 0;
  uint32_t stepCount = 0;
  float fixedStep = 1.0f / 60.0f;
  std::function<void(Body&, Body&, const ContactInfo&)> onContact;

  std::vector<std::unique_ptr<Body>> bodies;
  std::vector<Spring> springs;
  std::vector<Rope*> ropes;
  Particles* particles = nullptr;

  Body* addBody(const BodyParams& o) {
    auto b = std::make_unique<Body>();
    b->id = nextId_++;
    b->name = o.name.empty() ? (o.shape == Body::Sphere ? "Ball" : "Body") : o.name;
    b->shape = o.shape;
    b->size = o.size;
    b->radius = o.hasRadius ? o.radius : (o.shape == Body::Sphere ? std::max({o.size.x, o.size.y, o.size.z}) / 2 : std::max(o.size.x, o.size.z) / 2);
    if (b->shape != Body::Box && !(b->radius > 0)) b->radius = 1;
    b->length = o.shape == Body::Capsule ? std::max(0.0f, o.hasLength ? o.length : std::max(0.0f, o.size.y - b->radius * 2)) : 0;
    b->position = o.position; b->prevPosition = o.position;
    b->velocity = o.velocity; b->angularVelocity = o.angularVelocity;
    b->yaw = o.yaw;
    b->anchored = o.anchored;
    b->friction = clampf(o.friction, 0, 1);
    b->restitution = clampf(o.restitution, 0, 1);
    b->linearDamping = std::max(0.0f, o.linearDamping);
    b->angularDamping = std::max(0.0f, o.angularDamping);
    b->buoyancyScale = o.buoyancyScale; b->fluidDrag = o.fluidDrag;
    b->collideGrid = o.collideGrid; b->affectByWind = o.affectByWind;
    b->userData = o.userData; b->onContact = o.onContact;
    b->volume = bodyVolumeOf(*b);
    if (o.hasMass) b->mass = o.mass;
    else b->density = o.hasDensity ? o.density : 1000;
    if (o.hasMass || o.hasDensity) b->density = b->volume > 0 ? b->mass > 0 ? b->mass / b->volume : o.density : o.density;
    if (!o.hasMass) b->mass = b->density * b->volume;
    if (b->mass > 0 && b->volume > 0) b->density = b->mass / b->volume;
    b->invMass = (b->anchored || !(b->mass > 0)) ? 0 : 1.0f / b->mass;
    b->sleeping = o.anchored;
    Body* ptr = b.get();
    bodies.push_back(std::move(b));
    return ptr;
  }
  bool removeBody(Body* body) {
    for (size_t i = 0; i < bodies.size(); i++) {
      if (bodies[i].get() == body) {
        bodies.erase(bodies.begin() + static_cast<long>(i));
        springs.erase(std::remove_if(springs.begin(), springs.end(),
                                       [&](const Spring& s) { return s.a == body || s.b == body; }),
                      springs.end());
        return true;
      }
    }
    return false;
  }
  Body* getBody(int id) {
    for (auto& b : bodies) if (b->id == id) return b.get();
    return nullptr;
  }
  void wake(Body* b) { if (b) { b->sleeping = false; b->sleepTimer = 0; } }
  void wakeAll() { for (auto& b : bodies) wake(b.get()); }
  Spring* addSpring(Body* a, Body* b, float restLength, float stiffness = 60, float damping = 4) {
    springs.push_back({a, b, restLength, stiffness, damping, false});
    wake(a); wake(b);
    return &springs.back();
  }
  Spring* addDistanceJoint(Body* a, Body* b, float stiffness = 4000, float damping = 40) {
    float dist = (b->position - a->position).length();
    return addSpring(a, b, dist, stiffness, damping);
  }
  void addRope(Rope* rope) { ropes.push_back(rope); }
  void setGrid(Grid* g) {
    grid = g;
    if (g) g->wind = wind;
  }

  FluidInfo sampleFluid(const Body& body) const {
    FluidInfo out;
    if (!grid) return out;
    Vec3 s = bodySizeOf(body);
    Vec3 p = body.position;
    const Vec3 pts[6] = {
        p,
        {p.x, p.y - s.y / 2 + 0.25f, p.z},
        {p.x - s.x / 4, p.y - s.y / 4, p.z - s.z / 4},
        {p.x + s.x / 4, p.y - s.y / 4, p.z + s.z / 4},
        {p.x + s.x / 4, p.y - s.y / 4, p.z - s.z / 4},
        {p.x - s.x / 4, p.y - s.y / 4, p.z + s.z / 4}};
    float dens = 0, tempSum = 0;
    int liquidWet = 0;
    for (auto& pt : pts) {
      FluidSample sm = grid->sampleAt(pt);
      if (sm.liquid) { liquidWet++; dens += sm.density; tempSum += sm.temp; }
      else if (sm.gas && sm.density > 0) dens += sm.density * 0.02f;
    }
    out.submerged = static_cast<float>(liquidWet) / 6.0f;
    out.density = liquidWet ? dens / liquidWet : 0;
    out.temp = liquidWet ? tempSum / liquidWet : grid->ambientTemp;
    out.any = liquidWet > 0;
    return out;
  }

  // Advance by dt (clamped), substepped at <= fixedStep. Steps the grid
  // once per call, exactly like the JS world. Returns contacts.
  const std::vector<ContactInfo>& step(float dt) {
    contacts_.clear();
    if (!(dt > 0) || !std::isfinite(dt)) return contacts_;
    dt = std::min(dt, 0.25f);
    int n = std::max(1, static_cast<int>(std::ceil(dt / fixedStep)));
    float h = dt / n;
    for (int s = 0; s < n; s++) { time += h; stepSub(h); }
    stepCount++;
    if (grid) grid->step(1.0f / 60.0f);
    return contacts_;
  }
  int advance(float frameDt) {
    if (!(frameDt > 0)) return 0;
    frameDt = std::min(frameDt, 0.25f);
    accumulator_ += frameDt;
    int steps = 0;
    while (accumulator_ >= fixedStep && steps < 8) {
      step(fixedStep);
      accumulator_ -= fixedStep;
      steps++;
    }
    if (steps >= 8) accumulator_ = 0;
    return steps;
  }
  const std::vector<ContactInfo>& contacts() const { return contacts_; }
  std::vector<Body*> bodiesInBox(const Vec3& center, const Vec3& size) {
    std::vector<Body*> out;
    for (auto& b : bodies) {
      AABB bb = bodyAABB(*b);
      if (std::abs(bb.center.x - center.x) <= (bb.size.x + size.x) / 2 &&
          std::abs(bb.center.y - center.y) <= (bb.size.y + size.y) / 2 &&
          std::abs(bb.center.z - center.z) <= (bb.size.z + size.z) / 2)
        out.push_back(b.get());
    }
    return out;
  }

 private:
  int nextId_ = 1;
  float accumulator_ = 0;
  std::vector<ContactInfo> contacts_;

  void stepSub(float h);
  void resolveGridGround(Body& body);
  void resolvePair(Body& a, Body& b, const ContactInfo& contact);
  void applyFrictionTorque(Body& body, const Vec3& point, const Vec3& j, float sign);
  bool narrowPhase(Body& a, Body& b, ContactInfo& out);
};

inline void Particles::step(float dt, World& world) {
  if (!(dt > 0)) return;
  dt = std::min(dt, 0.05f);
  time += dt;
  Grid* g = world.grid;
  for (size_t i = list.size(); i-- > 0;) {
    Particle& p = list[i];
    p.life -= dt;
    if (p.life <= 0) { list[i] = list.back(); list.pop_back(); continue; }
    p.velocity.y -= world.gravity * p.gravityFactor * dt;
    bool light = true; // smoke/steam colour heuristic not needed; wind applies gently
    (void)light;
    p.velocity.x += world.wind.x * dt * 0.3f;
    p.velocity.z += world.wind.z * dt * 0.3f;
    float dk = std::exp(-p.drag * dt);
    p.velocity = p.velocity * dk;
    if (g) {
      FluidSample sm = g->sampleAt(p.position);
      if (sm.solid) p.life = std::min(p.life, 0.05f);
      if (sm.liquid) {
        float fx = std::exp(-3 * dt), fy = std::exp(-2.2 * dt);
        p.velocity.x *= fx; p.velocity.z *= fx; p.velocity.y *= fy;
      }
    }
    p.position += p.velocity * dt;
    for (auto& bp : world.bodies) {
      Body& b = *bp;
      if (b.invMass == 0) continue;
      AABB bb = bodyAABB(b);
      if (p.position.x > bb.min.x && p.position.x < bb.max.x &&
          p.position.y > bb.min.y && p.position.y < bb.max.y &&
          p.position.z > bb.min.z && p.position.z < bb.max.z) {
        p.life = std::min(p.life, 0.08f);
        break;
      }
    }
  }
}

inline void World::resolveGridGround(Body& body) {
  Vec3 s = bodySizeOf(body);
  float halfY = s.y / 2;
  float footY = body.position.y - halfY;
  const float ox[5] = {0, -0.25f, 0.25f, 0.25f, -0.25f};
  const float oz[5] = {0, -0.25f, 0.25f, -0.25f, 0.25f};
  bool found = false;
  float bestTop = 0;
  for (int i = 0; i < 5; i++) {
    float top;
    if (!grid->topSolidAt(body.position.x + ox[i] * s.x, body.position.z + oz[i] * s.z,
                           body.position.y + halfY, top))
      continue;
    if (top > footY - 0.001f && top < body.position.y + halfY * 0.5f) {
      if (!found || top > bestTop) { bestTop = top; found = true; }
    }
  }
  if (found && footY < bestTop) {
    body.position.y += (bestTop - footY);
    if (body.velocity.y < 0) {
      float impact = -body.velocity.y;
      body.velocity.y = impact > 1.2f ? impact * body.restitution : 0;
      body.grounded = true;
      if (impact > 4) wake(&body);
    }
  }
}

inline void World::applyFrictionTorque(Body& body, const Vec3& point, const Vec3& j, float sign) {
  if (body.invMass == 0) return;
  Vec3 r = point - body.position;
  Vec3 tq = r.cross(j * sign);
  if (body.shape == Body::Sphere) {
    float inertia = 0.4f * body.mass * body.radius * body.radius;
    if (inertia > 0) body.angularVelocity += tq * (1.0f / inertia);
  } else {
    Vec3 s = bodySizeOf(body);
    float iy = body.mass * (s.x * s.x + s.z * s.z) / 12.0f;
    if (iy > 0) body.yawVelocity += tq.y / iy;
  }
}

inline void World::resolvePair(Body& a, Body& b, const ContactInfo& contactIn) {
  float invSum = a.invMass + b.invMass;
  if (!(invSum > 0)) return;
  ContactInfo contact = contactIn;
  contact.a = &a; contact.b = &b;
  Vec3 n = contact.normal;
  float pen = contact.penetration;
  float corr = std::max(0.0f, pen - 0.01f) / invSum;
  a.position -= n * (corr * a.invMass);
  b.position += n * (corr * b.invMass);
  Vec3 rv = b.velocity - a.velocity;
  float vn = rv.dot(n);
  if (vn >= 0) return;
  float e = std::max(a.restitution, b.restitution);
  if (-vn < 0.6f) e = 0;
  float j = -(1 + e) * vn / invSum;
  b.velocity += n * (j * b.invMass);
  a.velocity -= n * (j * a.invMass);
  Vec3 t = rv - n * vn;
  float tl = t.length();
  if (tl > 1e-9f) {
    float mu = std::sqrt(std::max(0.0f, a.friction * b.friction));
    float jt = std::min(j * mu, tl / invSum);
    Vec3 u = t * (1.0f / tl);
    Vec3 jtVec = u * jt;
    b.velocity -= jtVec * b.invMass;
    a.velocity += jtVec * a.invMass;
    applyFrictionTorque(a, contact.point, jtVec, -1);
    applyFrictionTorque(b, contact.point, jtVec, 1);
  }
  if (n.y > 0.55f && b.invMass > 0) b.grounded = true;
  if (n.y < -0.55f && a.invMass > 0) a.grounded = true;
  wake(&a); wake(&b);
  contact.relativeSpeed = vn;
  contact.impulse = j;
  contacts_.push_back(contact);
  if (a.onContact) { try { a.onContact(a, b, contact); } catch (...) {} }
  if (b.onContact) { try { b.onContact(b, a, contact); } catch (...) {} }
  if (onContact) { try { onContact(a, b, contact); } catch (...) {} }
}

namespace detail {
inline bool contactSphereSphere(Body& a, Body& b, ContactInfo& out) {
  Vec3 d = b.position - a.position;
  float rr = a.radius + b.radius;
  float d2 = d.lengthSq();
  if (d2 >= rr * rr) return false;
  float dist = std::sqrt(d2);
  Vec3 n = d2 < 1e-12f ? Vec3{0, 1, 0} : d * (1.0f / dist);
  out.normal = n;
  out.penetration = rr - dist;
  out.point = a.position + n * (a.radius - (rr - dist) / 2);
  return true;
}
inline bool contactSphereBox(Body& sph, Body& box, bool flipBallIsB, ContactInfo& out) {
  AABB abb = bodyAABB(box);
  Vec3 p = sph.position;
  Vec3 c{clampf(p.x, abb.min.x, abb.max.x), clampf(p.y, abb.min.y, abb.max.y), clampf(p.z, abb.min.z, abb.max.z)};
  Vec3 d = p - c;
  float d2 = d.lengthSq();
  if (d2 < 1e-12f) {
    // centre inside the box: smallest-penetration axis escape
    struct Pen { int axis; float pen; float dir; };
    Pen pens[3] = {{0, std::min(p.x - abb.min.x, abb.max.x - p.x), (p.x - abb.center.x) >= 0 ? 1.f : -1.f},
                   {1, std::min(p.y - abb.min.y, abb.max.y - p.y), (p.y - abb.center.y) >= 0 ? 1.f : -1.f},
                   {2, std::min(p.z - abb.min.z, abb.max.z - p.z), (p.z - abb.center.z) >= 0 ? 1.f : -1.f}};
    std::sort(pens, pens + 3, [](const Pen& u, const Pen& v) { return u.pen < v.pen; });
    Vec3 n{0, 0, 0};
    n[pens[0].axis] = pens[0].dir * (flipBallIsB ? 1.0f : -1.0f);
    out.normal = n;
    out.penetration = sph.radius + pens[0].pen;
    out.point = p;
    return true;
  }
  if (d2 >= sph.radius * sph.radius) return false;
  float dist = std::sqrt(d2);
  Vec3 nBoxToSphere = d * (1.0f / dist);
  out.penetration = sph.radius - dist;
  out.point = c;
  out.normal = flipBallIsB ? nBoxToSphere : -nBoxToSphere;
  return true;
}
inline bool contactBoxBox(Body& a, Body& b, ContactInfo& out) {
  AABB A = bodyAABB(a), B = bodyAABB(b);
  Vec3 d = B.center - A.center;
  float px = (A.size.x + B.size.x) / 2 - std::abs(d.x);
  float py = (A.size.y + B.size.y) / 2 - std::abs(d.y);
  float pz = (A.size.z + B.size.z) / 2 - std::abs(d.z);
  if (px <= 0 || py <= 0 || pz <= 0) return false;
  int axis = 0; float pen = px, diff = d.x;
  if (py < pen) { axis = 1; pen = py; diff = d.y; }
  if (pz < pen) { axis = 2; pen = pz; diff = d.z; }
  Vec3 n{0, 0, 0};
  n[axis] = diff >= 0 ? 1.0f : -1.0f;
  out.normal = n;
  out.penetration = pen;
  out.point = A.center;
  out.point[axis] = diff >= 0 ? A.max[axis] : A.min[axis];
  return true;
}
inline bool contactCapsuleSphere(Body& cap, Body& sph, bool flipSphIsB, ContactInfo& out) {
  float half = cap.length / 2;
  Vec3 p = cap.position;
  float cy = clampf(sph.position.y, p.y - half, p.y + half);
  Vec3 closest{p.x, cy, p.z};
  Vec3 d = sph.position - closest;
  float rr = cap.radius + sph.radius;
  float d2 = d.lengthSq();
  if (d2 >= rr * rr) return false;
  float dist = std::sqrt(d2);
  Vec3 nCapToSph = d2 < 1e-12f ? Vec3{0, 1, 0} : d * (1.0f / std::max(dist, 1e-6f));
  out.penetration = rr - dist;
  out.point = closest + nCapToSph * cap.radius;
  out.normal = flipSphIsB ? nCapToSph : -nCapToSph;
  return true;
}
}  // namespace detail

inline bool World::narrowPhase(Body& a, Body& b, ContactInfo& out) {
  bool aSph = a.shape == Body::Sphere, bSph = b.shape == Body::Sphere;
  bool aCap = a.shape == Body::Capsule, bCap = b.shape == Body::Capsule;
  if (aCap && bSph) return detail::contactCapsuleSphere(a, b, true, out);
  if (bCap && aSph) return detail::contactCapsuleSphere(b, a, false, out);
  if (aSph && bSph) return detail::contactSphereSphere(a, b, out);
  if (aSph && !bSph) return detail::contactSphereBox(a, b, false, out);
  if (!aSph && bSph) return detail::contactSphereBox(b, a, true, out);
  return detail::contactBoxBox(a, b, out);
}

inline void World::stepSub(float h) {
  for (auto& bp : bodies) {
    Body& b = *bp;
    b.force = {0, 0, 0};
    b.grounded = false;
  }
  for (auto& s : springs) {
    if (s.broken || !s.a || !s.b) continue;
    Vec3 d = s.b->position - s.a->position;
    float dist = d.length();
    if (dist < 1e-6f) continue;
    Vec3 u = d * (1.0f / dist);
    Vec3 rv = s.b->velocity - s.a->velocity;
    float force = s.stiffness * (dist - s.restLength) + s.damping * rv.dot(u);
    s.a->force += u * force;
    s.b->force -= u * force;
    wake(s.a); wake(s.b);
  }
  for (auto& bp : bodies) {
    Body& b = *bp;
    if (b.invMass == 0 || b.sleeping) continue;
    b.velocity.y -= gravity * h;
    if (b.affectByWind) {
      b.velocity.x += wind.x * h * 2;
      b.velocity.z += wind.z * h * 2;
    }
    FluidInfo fl = sampleFluid(b);
    if (fl.density > 0 && b.density > 0) {
      b.fluidSmooth += (fl.submerged - b.fluidSmooth) * std::min(1.0f, 8 * h);
      float sub = b.fluidSmooth;
      float buoy = std::min(gravity * 2.5f,
                            gravity * (fl.density / b.density) * sub * b.buoyancyScale);
      b.velocity.y += buoy * h;
      float sample = std::max(0.15f, sub);
      float dkXZ = std::exp(-b.fluidDrag * sample * h);
      b.velocity.x *= dkXZ; b.velocity.z *= dkXZ;
      b.velocity.y *= std::exp(-b.fluidDrag * 1.1f * sample * h);
    }
    b.velocity += b.force * (b.invMass * h);
    float dk = std::exp(-b.linearDamping * h);
    b.velocity = b.velocity * dk;
    float adk = std::exp(-b.angularDamping * h);
    b.angularVelocity = b.angularVelocity * adk;
    b.yawVelocity *= adk;
    b.prevPosition = b.position;
    b.position += b.velocity * h;
    b.yaw += b.yawVelocity * h;
    if (grid && b.collideGrid) resolveGridGround(b);
  }
  std::vector<AABB> boxes;
  boxes.reserve(bodies.size());
  for (auto& bp : bodies) boxes.push_back(bodyAABB(*bp));
  for (size_t i = 0; i < bodies.size(); i++) {
    for (size_t j = i + 1; j < bodies.size(); j++) {
      Body& A = *bodies[i];
      Body& B = *bodies[j];
      if (A.invMass == 0 && B.invMass == 0) continue;
      const AABB& ba = boxes[i];
      const AABB& bb = boxes[j];
      if (ba.max.x < bb.min.x || ba.min.x > bb.max.x ||
          ba.max.y < bb.min.y || ba.min.y > bb.max.y ||
          ba.max.z < bb.min.z || ba.min.z > bb.max.z) continue;
      ContactInfo contact;
      if (narrowPhase(A, B, contact)) resolvePair(A, B, contact);
    }
  }
  for (auto& bp : bodies) {
    Body& b = *bp;
    if (b.invMass == 0) continue;
    float sp2 = b.velocity.lengthSq();
    float aSp2 = b.angularVelocity.lengthSq();
    if (b.grounded && sp2 < 0.04f && aSp2 < 0.01f && std::abs(b.yawVelocity) < 0.01f) {
      b.sleepTimer += h;
      if (b.sleepTimer > 0.6f) {
        b.sleeping = true;
        b.velocity = {0, 0, 0};
        b.angularVelocity = {0, 0, 0};
        b.yawVelocity = 0;
      }
    } else {
      b.sleepTimer = 0;
    }
  }
  for (Rope* rope : ropes) rope->step(h, gravity, grid, grid != nullptr, grid ? grid->origin.y : 0.0f);
  if (particles) particles->step(h, *this);
}

// ------------------------------------------------------------- Demo scene
// Mirror of Sim.createDemoScene (js/sim.js): tank + water + sand + wood +
// gas + a floater crate, a sinking rock, a beach ball and a buoy.
// Caller owns the Grid and World (grid is referenced by the world).
struct DemoScene {
  std::unique_ptr<Grid> grid;
  std::unique_ptr<World> world;
  Body *crate = nullptr, *rock = nullptr, *ball = nullptr, *buoy = nullptr;
  Particles particles;
  DemoScene() : particles(600) {}
};

inline void buildDemoScene(DemoScene& scene, const Vec3& origin = Vec3{0, 0, 0}, uint32_t seed = 123456789u) {
  const int W = 24, H = 18, D = 24;
  scene.grid = std::make_unique<Grid>(W, H, D, origin, 1.0f, seed);
  scene.world = std::make_unique<World>();
  World& world = *scene.world;
  Grid& grid = *scene.grid;
  world.setGrid(&grid);
  float cx = origin.x + W / 2.0f, cz = origin.z + D / 2.0f;
  auto wall = [&](const char* name, const Vec3& pos, const Vec3& size) {
    BodyParams p;
    p.name = name; p.shape = Body::Box; p.anchored = true;
    p.position = pos; p.size = size; p.friction = 0.7f;
    return world.addBody(p);
  };
  wall("TankFloor", {cx, origin.y - 0.5f, cz}, {W + 2.0f, 1, D + 2.0f});
  wall("TankWallN", {cx, origin.y + H / 2.0f, origin.z - 0.5f}, {W + 2.0f, static_cast<float>(H), 1});
  wall("TankWallS", {cx, origin.y + H / 2.0f, origin.z + D + 0.5f}, {W + 2.0f, static_cast<float>(H), 1});
  wall("TankWallW", {origin.x - 0.5f, origin.y + H / 2.0f, cz}, {1, static_cast<float>(H), D + 2.0f});
  wall("TankWallE", {origin.x + W + 0.5f, origin.y + H / 2.0f, cz}, {1, static_cast<float>(H), D + 2.0f});

  grid.fillBox(0, 0, 0, W - 1, 0, D - 1, Solid);
  grid.fillBox(1, 1, 2, 11, 6, 21, Water);
  grid.fillBox(15, 1, 3, 20, 3, 8, Sand);
  grid.fillBox(15, 1, 14, 20, 2, 19, Wood);
  grid.fillBox(2, 10, 2, 9, 11, 9, Gas, false, 1e30f, 900);

  auto mk = [&](const char* name, Body::Shape shape, const Vec3& pos, const Vec3& size, float radius,
                float density, float restitution, float friction) {
    BodyParams p;
    p.name = name; p.shape = shape; p.position = pos; p.size = size;
    p.radius = radius; p.hasRadius = shape != Body::Box;
    p.density = density; p.hasDensity = true;
    p.restitution = restitution; p.friction = friction;
    return world.addBody(p);
  };
  scene.crate = mk("Crate", Body::Box, {origin.x + 6, origin.y + 10, origin.z + 12}, {2, 2, 2}, 1, 420, 0.2f, 0.6f);
  scene.rock = mk("Rock", Body::Box, {origin.x + 8, origin.y + 12, origin.z + 18}, {2, 2, 2}, 1, 2400, 0.2f, 0.8f);
  scene.ball = mk("BeachBall", Body::Sphere, {origin.x + 15, origin.y + 13, origin.z + 15}, {2.4f, 2.4f, 2.4f}, 1.2f, 90, 0.55f, 0.3f);
  scene.buoy = mk("Buoy", Body::Sphere, {origin.x + 18, origin.y + 9, origin.z + 6}, {1.8f, 1.8f, 1.8f}, 0.9f, 300, 0.3f, 0.4f);
  world.particles = &scene.particles;
}

}  // namespace bloxit
