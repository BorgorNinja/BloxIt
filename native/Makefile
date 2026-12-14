# bloxit-native — dependency-free native build (g++ + make only).
#
#   make            build ./bloxit-native
#   make test       build + run --selftest
#   make install    install to $(PREFIX) (default /usr/local; DESTDIR respected)
#   make deb        build bloxit-native_<version>_<arch>.deb (needs dpkg-deb)
#   make clean
CXX ?= g++
CXXFLAGS ?= -O2 -std=c++17 -Wall -Wextra -pthread
PREFIX ?= /usr/local
DESTDIR ?=
VERSION ?= 1.0.0
TARGET := bloxit-native

all: $(TARGET)

$(TARGET): src/main.cpp bloxit_sim.hpp
	$(CXX) $(CXXFLAGS) -o $@ src/main.cpp -lm

test: $(TARGET)
	./$(TARGET) --selftest

install: $(TARGET)
	install -Dm755 $(TARGET) $(DESTDIR)$(PREFIX)/bin/$(TARGET)
	install -Dm644 ../packaging/linux/bloxit-native.desktop $(DESTDIR)$(PREFIX)/share/applications/bloxit-native.desktop
	if [ -f ../build/icons/icon-player-512.png ]; then \
		install -Dm644 ../build/icons/icon-player-512.png $(DESTDIR)$(PREFIX)/share/icons/hicolor/512x512/apps/bloxit-native.png; \
	fi

uninstall:
	rm -f $(DESTDIR)$(PREFIX)/bin/$(TARGET)
	rm -f $(DESTDIR)$(PREFIX)/share/applications/bloxit-native.desktop
	rm -f $(DESTDIR)$(PREFIX)/share/icons/hicolor/512x512/apps/bloxit-native.png

# Debian package staging (CI uses the same steps on ubuntu-22.04).
deb: $(TARGET)
	@arch=$$(dpkg --print-architecture 2>/dev/null || uname -m); \
	if [ "$$arch" = "x86_64" ]; then arch=amd64; fi; \
	root=dist/debroot; \
	rm -rf $$root pkg; mkdir -p $$root/DEBIAN $$root/usr/bin \
		$$root/usr/share/applications $$root/usr/share/icons/hicolor/512x512/apps \
		$$root/usr/share/doc/bloxit-native; \
	install -Dm755 $(TARGET) $$root/usr/bin/$(TARGET); \
	install -Dm644 ../packaging/linux/bloxit-native.desktop $$root/usr/share/applications/bloxit-native.desktop; \
	if [ -f ../build/icons/icon-player-512.png ]; then \
		install -Dm644 ../build/icons/icon-player-512.png $$root/usr/share/icons/hicolor/512x512/apps/bloxit-native.png; \
	fi; \
	printf 'Package: bloxit-native\nVersion: $(VERSION)\nSection: games\nPriority: optional\nArchitecture: %s\nMaintainer: BorgorNinja\nDepends: libc6 (>= 2.35), libstdc++6 (>= 12)\nDescription: Browser-free BloxIt simulation engine\n Solid/liquid/gas physics playground binary (bloxit-native --demo).\n' "$$arch" > $$root/DEBIAN/control; \
	dpkg-deb --build --root-owner-group $$root dist/bloxit-native_$(VERSION)_$$arch.deb && \
	echo "built dist/bloxit-native_$(VERSION)_$$arch.deb"

clean:
	rm -f $(TARGET)
	rm -rf dist pkg

.PHONY: all test install uninstall deb clean
