// bloxit-native — the browser-free BloxIt engine binary.
//
// Modes:
//   bloxit-native --version          print version, exit 0
//   bloxit-native --selftest         run the native sim test suite
//   bloxit-native --headless [--frames N] [--out DIR]
//                                    scripted demo scene (water/sand/gas/
//                                    fire + floaters), stats to stdout,
//                                    optional PPM side-slice frames
//   bloxit-native --demo             interactive terminal playground:
//                                    paint cells with the keyboard, watch
//                                    liquids/gases/fire react. When stdout
//                                    is not a TTY it runs a scripted,
//                                    finite demo and exits (CI-safe).
//
// Rendering note (honest scope): this milestone is the native *simulation*
// core. The terminal renderer exists so the full solid+liquid+gas sim is
// playable today with zero dependencies; the SDL2/OpenGL window renderer
// (reusing js/gl.js shader strings, per docs/NATIVE-LINUX.md Phase 2) is
// the next native step and does not change any of this file's physics API.
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

#include "../bloxit_sim.hpp"

#if defined(__unix__) || defined(__APPLE__)
#include <termios.h>
#include <unistd.h>
#endif

using namespace bloxit;

static const char* VERSION = "1.0.0";

// ---------------------------------------------------------------- selftest
static int g_pass = 0, g_fail = 0;
#define CHECK(cond, name)                                                     \
  do {                                                                        \
    if (cond) { g_pass++; std::printf("PASS %s\n", name); }                   \
    else { g_fail++; std::printf("FAIL %s  (line %d)\n", name, __LINE__); }   \
  } while (0)
static bool approx(float a, float b, float eps) { return std::abs(a - b) <= eps; }

static int runSelftest() {
  std::printf("bloxit-native %s selftest (native sim: solids + liquids + gases + fire + buoyance)\n", VERSION);

  {  // water falls, lands, levels; mass conserved
    Grid g(16, 14, 16, Vec3{}, 1.0f, 7);
    g.fillBox(0, 0, 0, 15, 0, 15, Solid);
    g.fillBox(6, 10, 6, 9, 12, 9, Water);
    int before = g.count(Water);
    CHECK(before == 48, "water prefill 4x3x4");
    for (int i = 0; i < 120; i++) g.step();
    CHECK(g.count(Water) == before, "water mass conserved");
    int minY = 99, maxY = -1;
    for (int z = 0; z < g.d; z++) for (int y = 0; y < g.h; y++) for (int x = 0; x < g.w; x++)
      if (g.getType(x, y, z) == Water) { minY = std::min(minY, y); maxY = std::max(maxY, y); }
    CHECK(minY == 1, "water rests on floor (minY==1)");
    CHECK(maxY <= 7, "water fell and spread (maxY<=7)");
  }
  {  // sand sinks through water to the floor
    Grid g(12, 14, 12, Vec3{}, 1.0f, 11);
    g.fillBox(0, 0, 0, 11, 0, 11, Solid);
    g.fillBox(0, 1, 0, 11, 4, 11, Water);
    g.fillBox(5, 11, 5, 6, 12, 6, Sand);
    int before = g.count(Sand);
    for (int i = 0; i < 150; i++) g.step();
    CHECK(g.count(Sand) == before, "sand conserved");
    int atFloor = 0;
    for (int z = 0; z < g.d; z++) for (int x = 0; x < g.w; x++)
      if (g.getType(x, 1, z) == Sand) atFloor++;
    CHECK(atFloor >= 4, "sand sank through water to floor");
  }
  {  // gas rises; wind advects it
    Grid g(16, 14, 16, Vec3{}, 1.0f, 3);
    g.fillBox(0, 0, 0, 15, 0, 15, Solid);
    g.fillBox(4, 2, 4, 7, 3, 7, Gas, false, 1e30f, 4000);
    for (int i = 0; i < 40; i++) g.step();
    int maxY = -1;
    for (int z = 0; z < g.d; z++) for (int y = 0; y < g.h; y++) for (int x = 0; x < g.w; x++)
      if (g.getType(x, y, z) == Gas) maxY = std::max(maxY, y);
    CHECK(maxY >= 8, "gas rises");

    Grid g2(20, 10, 8, Vec3{}, 1.0f, 5);
    g2.wind = {1, 0, 0};
    g2.fillBox(0, 0, 0, 19, 0, 7, Solid);
    g2.fillBox(2, 1, 3, 3, 2, 4, Gas, false, 1e30f, 4000);
    auto meanX = [](const Grid& gr) {
      long s = 0; int n = 0;
      for (int z = 0; z < gr.d; z++) for (int y = 0; y < gr.h; y++) for (int x = 0; x < gr.w; x++)
        if (gr.getType(x, y, z) == Gas) { s += x; n++; }
      return n ? static_cast<float>(s) / n : -1.0f;
    };
    float x0 = meanX(g2);
    for (int i = 0; i < 60; i++) g2.step();
    CHECK(meanX(g2) > x0 + 0.5f, "wind advects gas +x");
  }
  {  // reactions: lava+water -> stone; fire spreads to wood; water douses fire
    Grid g(9, 9, 9, Vec3{}, 1.0f, 13);
    g.fillBox(0, 0, 0, 8, 0, 8, Solid);
    g.set(4, 1, 4, Lava);
    g.set(4, 1, 5, Water);
    for (int i = 0; i < 30; i++) g.step();
    CHECK(g.count(Lava) == 0, "lava+water consumed the lava cell");
    int stoneAbove = 0;
    for (int z = 0; z < 9; z++) for (int y = 1; y < 9; y++) for (int x = 0; x < 9; x++)
      if (g.getType(x, y, z) == Solid) stoneAbove++;
    CHECK(stoneAbove >= 1, "lava+water made stone");

    Grid g2(12, 8, 8, Vec3{}, 1.0f, 17);
    g2.fillBox(0, 0, 0, 11, 0, 7, Solid);
    g2.fillBox(3, 1, 3, 8, 2, 4, Wood);
    g2.set(2, 1, 3, Fire, 900, 500);
    for (int i = 0; i < 120; i++) g2.step();
    CHECK(g2.count(Fire) >= 2, "fire spreads into wood");

    Grid g3(8, 8, 8, Vec3{}, 1.0f, 19);
    g3.fillBox(0, 0, 0, 7, 0, 7, Solid);
    g3.set(4, 1, 4, Water, 20);
    g3.set(4, 2, 4, Fire, 900, 500);
    for (int i = 0; i < 60; i++) g3.step();
    CHECK(g3.count(Fire) == 0, "water extinguishes adjacent fire");
  }
  {  // solids: ball bounces & rests; sled friction; momentum swap
    World w;
    BodyParams fl; fl.name = "Floor"; fl.shape = Body::Box; fl.anchored = true;
    fl.position = {0, -0.5f, 0}; fl.size = {40, 1, 40}; fl.friction = 0.7f;
    w.addBody(fl);
    BodyParams bp; bp.shape = Body::Sphere; bp.radius = 1; bp.hasRadius = true;
    bp.restitution = 0.6f; bp.friction = 0.2f; bp.position = {0, 12, 0};
    Body* ball = w.addBody(bp);
    bool bounced = false; float prevVy = 0;
    for (int i = 0; i < 600; i++) {
      w.step(1.0f / 60);
      if (prevVy < -3 && ball->velocity.y > 1) bounced = true;
      prevVy = ball->velocity.y;
    }
    CHECK(bounced, "ball bounces");
    CHECK(approx(ball->position.y, 1.0f, 0.06f), "ball rests on floor at y=1");
    CHECK(std::abs(ball->velocity.y) < 0.5f, "ball settles");

    BodyParams sp; sp.name = "Sled"; sp.shape = Body::Box; sp.friction = 0.9f; sp.restitution = 0;
    sp.position = {-8, 1, 6}; sp.size = {2, 2, 2}; sp.velocity = {14, 0, 0};
    Body* sled = w.addBody(sp);
    float x0 = sled->position.x;
    for (int i = 0; i < 300; i++) w.step(1.0f / 60);
    CHECK(sled->position.x > x0 + 0.5f, "sled slides before friction stops it");
    CHECK(std::abs(sled->velocity.x) < 0.3f, "friction stops the sled");

    World w2; w2.gravity = 0;
    BodyParams s1p; s1p.shape = Body::Sphere; s1p.radius = 1; s1p.hasRadius = true;
    s1p.restitution = 1; s1p.friction = 0; s1p.mass = 2; s1p.hasMass = true;
    s1p.position = {-4, 0, 0}; s1p.velocity = {6, 0, 0};
    BodyParams s2p = s1p; s2p.position = {4, 0, 0}; s2p.velocity = {-6, 0, 0};
    Body* s1 = w2.addBody(s1p);
    Body* s2 = w2.addBody(s2p);
    for (int i = 0; i < 120; i++) w2.step(1.0f / 60);
    CHECK(s1->velocity.x < -3 && s2->velocity.x > 3, "equal spheres swap momentum");
  }
  {  // buoyancy in the demo scene: crate floats, rock sinks
    DemoScene scene;
    buildDemoScene(scene);
    for (int i = 0; i < 420; i++) scene.world->step(1.0f / 60);
    CHECK(scene.crate->position.y > 1.5f, "crate does not sink through floor");
    CHECK(scene.rock->position.y < scene.crate->position.y + 2.5f, "rock sits lower than floating crate");
    CHECK(scene.crate->position.y > scene.rock->position.y + 1.0f, "crate clearly floats above rock");
    auto counts = scene.grid->counts();
    CHECK(counts[Water] > 500, "demo pool water present");
    CHECK(counts[Sand] > 50 && counts[Wood] > 50 && counts[Gas] > 50, "demo sand/wood/gas present");
    // particles lifecycle inside the world
    int emitted = scene.particles.emit({12, 12, 12}, {0, 6, 0}, 20, 2, 0.8f);
    CHECK(emitted == 20 && scene.particles.list.size() == 20, "particles emit");
    for (int i = 0; i < 180; i++) scene.world->step(1.0f / 60);
    CHECK(scene.particles.list.empty(), "particles die of old age");
  }
  {  // springs + verlet rope
    World w; w.gravity = 0;
    BodyParams ap; ap.shape = Body::Sphere; ap.radius = 0.5f; ap.hasRadius = true; ap.mass = 1; ap.hasMass = true;
    ap.position = {0, 0, 0};
    BodyParams bp2 = ap; bp2.position = {10, 0, 0};
    Body* a = w.addBody(ap);
    Body* b = w.addBody(bp2);
    w.addSpring(a, b, 4, 60, 2);
    float d0 = std::abs(b->position.x - a->position.x);
    for (int i = 0; i < 240; i++) w.step(1.0f / 60);
    float d1 = std::abs(b->position.x - a->position.x);
    CHECK(d1 < d0 - 3, "spring pulls bodies together");

    Rope rope = makeRope({0, 10, 0}, {8, 10, 0}, 8, false);
    World w3;
    for (int i = 0; i < 240; i++) rope.step(1.0f / 60, w3.gravity);
    CHECK(rope.points[4].position.y < 9.4f, "verlet rope middle sags");
    CHECK(approx(rope.points[0].position.y, 10.0f, 1e-4f), "rope pin holds");
  }

  std::printf("NATIVE SIM TESTS: %d passed, %d failed\n", g_pass, g_fail);
  if (g_fail == 0) std::printf("ALL NATIVE SIM TESTS PASSED\n");
  return g_fail ? 1 : 0;
}

// ------------------------------------------------------------ PPM output
static void cellColor(Cell t, uint8_t& r, uint8_t& g, uint8_t& b) {
  switch (t) {
    case Solid: r = 105; g = 108; b = 115; break;
    case Wood: r = 150; g = 100; b = 55; break;
    case Water: r = 45; g = 130; b = 255; break;
    case Lava: r = 255; g = 110; b = 25; break;
    case Gas: r = 170; g = 140; b = 220; break;
    case Fire: r = 255; g = 150; b = 40; break;
    case Ice: r = 190; g = 225; b = 255; break;
    case Sand: r = 220; g = 200; b = 130; break;
    default: r = 18; g = 20; b = 26; break;
  }
}
static bool writePPM(const std::string& path, const Grid& grid, int zSlice, int scale) {
  int W = grid.w * scale, H = grid.h * scale;
  std::FILE* f = std::fopen(path.c_str(), "wb");
  if (!f) return false;
  std::fprintf(f, "P6\n%d %d\n255\n", W, H);
  std::vector<uint8_t> row(static_cast<size_t>(W) * 3);
  for (int yi = 0; yi < H; yi++) {
    int cellY = grid.h - 1 - (yi / scale);
    for (int xi = 0; xi < W; xi++) {
      int cellX = xi / scale;
      uint8_t r, g, b;
      cellColor(grid.getType(cellX, cellY, zSlice), r, g, b);
      row[xi * 3 + 0] = r; row[xi * 3 + 1] = g; row[xi * 3 + 2] = b;
    }
    std::fwrite(row.data(), 1, row.size(), f);
  }
  std::fclose(f);
  return true;
}

// --------------------------------------------------------------- headless
static int runHeadless(int frames, const std::string& outDir) {
  DemoScene scene;
  buildDemoScene(scene, Vec3{0, 0, 0}, 424242);
  Grid& grid = *scene.grid;
  World& world = *scene.world;
  std::printf("bloxit-native %s headless demo: %d frames, grid %dx%dx%d\n", VERSION, frames, grid.w, grid.h, grid.d);
  int ppmOk = 0, ppmFail = 0;
  for (int f = 0; f < frames; f++) {
    // scripted weather: pour water + sand early on, puff gas, light the wood
    if (f == 10) {
      grid.fillBox(2, 16, 10, 5, 17, 13, Water);
      grid.fillBox(18, 16, 4, 20, 17, 6, Sand);
    }
    if (f == 80) grid.fillBox(16, 3, 15, 19, 4, 18, Gas, false, 1e30f, 900);
    if (f == 140) grid.set(14, 1, 16, Fire, 900, 600);
    if (f == 60) scene.particles.emit({12, 14, 12}, {0, 4, 0}, 60, 6, 1.4f, {90, 170, 255}, 0.8f);
    world.step(1.0f / 60);
    if (f % 30 == 0 || f == frames - 1) {
      auto c = grid.counts();
      std::printf("frame %3d  Water=%d Sand=%d Gas=%d Fire=%d Wood=%d Lava=%d  crateY=%.2f rockY=%.2f ballY=%.2f particles=%zu\n",
                  f, c[Water], c[Sand], c[Gas], c[Fire], c[Wood], c[Lava],
                  scene.crate->position.y, scene.rock->position.y, scene.ball->position.y,
                  scene.particles.list.size());
    }
    if (!outDir.empty() && f % 30 == 0) {
      char buf[1024];
      std::snprintf(buf, sizeof(buf), "%s/frame_%04d.ppm", outDir.c_str(), f);
      if (writePPM(buf, grid, grid.d / 2, 8)) ppmOk++; else ppmFail++;
    }
  }
  std::printf("headless done. crate=(%.2f,%.2f,%.2f) rockY=%.2f ball=(%.2f,%.2f,%.2f)\n",
              scene.crate->position.x, scene.crate->position.y, scene.crate->position.z,
              scene.rock->position.y,
              scene.ball->position.x, scene.ball->position.y, scene.ball->position.z);
  if (!outDir.empty()) std::printf("PPM frames written: %d ok, %d failed\n", ppmOk, ppmFail);
  return 0;
}

// ------------------------------------------------------------------- demo
#if defined(__unix__) || defined(__APPLE__)
struct TermRaw {
  bool active = false;
  termios oldt{};
  bool enable() {
    if (!isatty(STDIN_FILENO)) return false;
    if (tcgetattr(STDIN_FILENO, &oldt) != 0) return false;
    termios raw = oldt;
    raw.c_lflag &= ~(ECHO | ICANON | IEXTEN | ISIG);
    raw.c_iflag &= ~(IXON | ICRNL | BRKINT | INPCK | ISTRIP);
    raw.c_oflag &= ~(OPOST);
    raw.c_cc[VMIN] = 0; raw.c_cc[VTIME] = 1;
    if (tcsetattr(STDIN_FILENO, TCSANOW, &raw) != 0) return false;
    active = true;
    return true;
  }
  void disable() {
    if (active) { tcsetattr(STDIN_FILENO, TCSANOW, &oldt); active = false; }
  }
};
#endif

static void printTextSlice(const Grid& grid, int zSlice, int cursorX, int cursorY, const char* tool) {
  std::printf("\033[H");
  for (int y = grid.h - 1; y >= 0; y--) {
    for (int x = 0; x < grid.w; x++) {
      Cell t = grid.getType(x, y, zSlice);
      const char* bg = "\033[0m";
      const char* ch = "  ";
      switch (t) {
        case Solid: bg = "\033[48;5;240m"; ch = "##"; break;
        case Wood: bg = "\033[48;5;130m"; ch = "WW"; break;
        case Water: bg = "\033[48;5;33m"; ch = "~~"; break;
        case Lava: bg = "\033[48;5;202m"; ch = "LL"; break;
        case Gas: bg = "\033[48;5;139m"; ch = "::"; break;
        case Fire: bg = "\033[48;5;214m"; ch = "FF"; break;
        case Ice: bg = "\033[48;5;153m"; ch = "II"; break;
        case Sand: bg = "\033[48;5;180m"; ch = "ss"; break;
        default: break;
      }
      if (x == cursorX && y == cursorY) { std::printf("\033[7m%s%s\033[27m\033[0m", bg, ch); }
      else std::printf("%s%s\033[0m", bg, ch);
    }
    std::printf("\033[K\n");
  }
  std::printf("\033[Ktool=%s  arrows/hjkl+space paint  1water 2lava 3sand 4gas 5fire 6wood 7stone 0erase  p pause  r reset  q quit\n", tool);
  std::fflush(stdout);
}

static int runDemo() {
#if defined(__unix__) || defined(__APPLE__)
  bool tty = ::isatty(STDOUT_FILENO) && ::isatty(STDIN_FILENO);
#else
  bool tty = false;
#endif
  if (!tty) {
    std::printf("bloxit-native demo (non-TTY: scripted run, %d frames)\n", 90);
    return runHeadless(90, "");
  }
#if defined(__unix__) || defined(__APPLE__)
  DemoScene scene;
  buildDemoScene(scene, Vec3{0, 0, 0}, 777);
  // NOTE: references are re-fetched every frame (reset replaces the grid).
  int cursorX = scene.grid->w / 2, cursorY = scene.grid->h / 2;
  Cell tool = Water;
  const char* toolName = "Water";
  bool paused = false;
  TermRaw term;
  term.enable();
  std::printf("\033[2J\033[?25l");  // clear + hide cursor
  auto cleanup = [&]() {
    std::printf("\033[?25h\033[0m\n");
    term.disable();
  };
  bool quit = false;
  while (!quit) {
    Grid& grid = *scene.grid;
    printTextSlice(grid, grid.d / 2, cursorX, cursorY, toolName);
    char buf[64];
    ssize_t n = ::read(STDIN_FILENO, buf, sizeof(buf));
    if (n > 0) {
      // parse keys (arrows = ESC [ A/B/C/D sequences)
      for (ssize_t i = 0; i < n && !quit; i++) {
        char c = buf[i];
        if (c == 27 && i + 2 < n && buf[i + 1] == '[') {
          char a = buf[i + 2];
          if (a == 'A') cursorY = std::min(grid.h - 1, cursorY + 1);
          if (a == 'B') cursorY = std::max(0, cursorY - 1);
          if (a == 'C') cursorX = std::min(grid.w - 1, cursorX + 1);
          if (a == 'D') cursorX = std::max(0, cursorX - 1);
          i += 2;
          continue;
        }
        switch (c) {
          case 'q': quit = true; break;
          case 'p': paused = !paused; break;
          case 'r': buildDemoScene(scene, Vec3{0, 0, 0}, 777); i = n; break;  // grid was replaced: stop this input batch
          case 'h': cursorX = std::max(0, cursorX - 1); break;
          case 'l': cursorX = std::min(grid.w - 1, cursorX + 1); break;
          case 'k': cursorY = std::min(grid.h - 1, cursorY + 1); break;
          case 'j': cursorY = std::max(0, cursorY - 1); break;
          case '1': tool = Water; toolName = "Water"; break;
          case '2': tool = Lava; toolName = "Lava"; break;
          case '3': tool = Sand; toolName = "Sand"; break;
          case '4': tool = Gas; toolName = "Gas"; break;
          case '5': tool = Fire; toolName = "Fire"; break;
          case '6': tool = Wood; toolName = "Wood"; break;
          case '7': tool = Solid; toolName = "Stone"; break;
          case '0': tool = Empty; toolName = "Erase"; break;
          case ' ': {
            for (int ddx = -1; ddx <= 1; ddx++)
              for (int ddy = -1; ddy <= 1; ddy++)
                grid.set(cursorX + ddx, cursorY + ddy, grid.d / 2, tool);
            break;
          }
          default: break;
        }
      }
    }
    if (!paused) scene.world->step(1.0f / 60);
  }
  cleanup();
  std::printf("bloxit-native demo exited. Re-run anytime: bloxit-native --demo\n");
  return 0;
#else
  return runHeadless(90, "");
#endif
}

static void printUsage() {
  std::printf(
      "bloxit-native %s — browser-free BloxIt simulation engine\n"
      "\n"
      "Usage:\n"
      "  bloxit-native --version\n"
      "  bloxit-native --selftest\n"
      "  bloxit-native --headless [--frames N] [--out DIR]\n"
      "  bloxit-native --demo\n"
      "\n"
      "Solid bodies, cellular liquids, gases, fire and buoyancy with zero\n"
      "runtime dependencies. See docs/NATIVE-LINUX.md in the BloxIt repo.\n",
      VERSION);
}

int main(int argc, char** argv) {
  std::string mode = "demo";
  int frames = 300;
  std::string outDir;
  for (int i = 1; i < argc; i++) {
    std::string a = argv[i];
    if (a == "--version" || a == "-v") { std::printf("bloxit-native %s\n", VERSION); return 0; }
    else if (a == "--selftest") mode = "selftest";
    else if (a == "--headless") mode = "headless";
    else if (a == "--demo") mode = "demo";
    else if (a == "--frames" && i + 1 < argc) frames = std::atoi(argv[++i]);
    else if (a == "--out" && i + 1 < argc) outDir = argv[++i];
    else if (a == "--help" || a == "-h") { printUsage(); return 0; }
    else { std::fprintf(stderr, "bloxit-native: unknown argument '%s'\n", a.c_str()); printUsage(); return 2; }
  }
  if (mode == "selftest") return runSelftest();
  if (mode == "headless") return runHeadless(frames, outDir);
  return runDemo();
}
