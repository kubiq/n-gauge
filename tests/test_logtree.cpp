// ============================================================================
// test_logtree.cpp  —  the month folders on the card (log_tree.cpp), run on a
// folder of this PC: 400 logs moved, none lost, and found by name throughout.
// ============================================================================
#include "test.h"
#include <cstdlib>
#include <map>
#include <set>
#include <string>
#include <unistd.h>
static char base[] = "/tmp/logtreeXXXXXX";
#define LOGTREE_BASE "./card"
#include "../firmware/car_gauge_v1/log_tree.cpp"

using std::string;

static void put(const string &path, const string &text) {
  FILE *f = fopen((string(LOGTREE_BASE) + path).c_str(), "w");
  fputs(text.c_str(), f);
  fclose(f);
}
static string get(const string &path) {
  FILE *f = fopen((string(LOGTREE_BASE) + path).c_str(), "r");
  if (!f) return "(none)";
  char b[128] = "";
  if (!fgets(b, sizeof(b), f)) b[0] = '\0';
  fclose(f);
  return b;
}
static void freshCard() {
  if (system("rm -rf ./card && mkdir ./card")) abort();
}
static string openLog;
static bool isOpen(const char *n) { return openLog == n; }

static std::multiset<string> walk() {
  std::multiset<string> out;
  LogWalk w;
  CHECK(w.open());
  while (const char *n = w.next()) {
    out.insert(n);
    CHECK(w.size() >= 0);
  }
  CHECK(!w.failed());
  return out;
}
static string find(const char *n) {
  char p[80];
  return logtree_find(n, p, sizeof(p)) ? p : "(none)";
}

static void only_dated_drive_logs_have_a_folder() {
  char f[8];
  CHECK(logtree_folder("drive_2026-12-04_10-48_26e390.csv.nge", f) && !strcmp(f, "2026-12"));
  CHECK(logtree_folder("trip_2026-09-25_14-32.gpx", f) && !strcmp(f, "2026-09"));
  CHECK(logtree_folder("track_2026-10-17_11-23_f7aac3.vbo", f) && !strcmp(f, "2026-10"));
  CHECK(!logtree_folder("drive_0012_3fa81c.csv.nge", f));
  CHECK(!logtree_folder("drive_2026.csv", f));
  CHECK(!logtree_folder("bootlog.txt", f));
  CHECK(!logtree_folder("firmware_2026-12-04.bin", f));
  CHECK(!logtree_folder("drive_2026-12-04_10-48_26e390.csv.nge.dup", f));
  CHECK(!logtree_folder("", f));
}

static void a_card_of_logs_is_moved_and_none_is_lost() {
  freshCard();
  std::map<string, string> all;
  for (int i = 0; i < 400; i++) {
    char n[64];
    snprintf(n, sizeof(n), "%s_2026-%02d-%02d_10-%02d_%06x.%s", i % 2 ? "trip" : "drive",
             9 + i / 100, 1 + i % 28, i % 60, i, i % 2 ? "gpx.nge" : "csv.nge");
    all[n] = "log " + std::to_string(i);
  }
  for (const char *n : {"bootlog.txt", "sleeplog_0001.txt", "drive_0003_3fa81c.csv", "firmware.bin"})
    all[n] = n;
  for (auto &f : all) put("/" + f.first, f.second);
  openLog = "drive_2026-12-21_10-00_00012c.csv.nge";
  CHECK(all.count(openLog));

  int moved = 0;
  LogMove m;
  while ((m = logtree_move_one(isOpen)) == LOG_MOVE_DONE) {
    if (++moved % 50) continue;
    CHECK_EQ(walk().size(), all.size());
    for (auto &f : all) CHECK(get(find(f.first.c_str())) == f.second);
  }
  CHECK_EQ(m, LOG_MOVE_NONE);
  CHECK_EQ(moved, 399);

  const std::multiset<string> seen = walk();
  CHECK_EQ(seen.size(), all.size());
  for (auto &f : all) {
    CHECK_EQ(seen.count(f.first), 1);
    CHECK(get(find(f.first.c_str())) == f.second);
    CHECK_EQ(logtree_size(f.first.c_str()), f.second.size());
  }
  CHECK(find(openLog.c_str()) == "/" + openLog);
  CHECK(find("bootlog.txt") == "/bootlog.txt");
  CHECK(find("drive_0003_3fa81c.csv") == "/drive_0003_3fa81c.csv");
  openLog = "";
  CHECK_EQ(logtree_move_one(isOpen), LOG_MOVE_DONE);
  CHECK_EQ(logtree_move_one(isOpen), LOG_MOVE_NONE);
}

static void a_move_cut_off_by_a_power_loss_keeps_the_data() {
  freshCard();
  const char *n = "trip_2026-11-01_10-00_abc123.gpx.nge";
  put(string("/") + n, "data");
  if (system("mkdir ./card/2026-11")) abort();
  put(string("/2026-11/") + n, "data");
  CHECK(logtree_doubled(n));
  CHECK_EQ(logtree_move_one(isOpen), LOG_MOVE_DOUBLE);
  CHECK(!logtree_doubled(n));
  CHECK_EQ(logtree_move_one(isOpen), LOG_MOVE_NONE);
  CHECK_EQ(walk().size(), 1);
  CHECK(get(find(n)) == "data");
  CHECK(get(string("/") + n + ".dup") == "data");
}

static void strange_folders_and_files_are_left_alone() {
  freshCard();
  if (system("mkdir -p ./card/2026-11/sub './card/System Volume Information' ./card/2026-1x")) abort();
  put("/2026-11/notes.csv", "x");
  put("/2026-11/trip_2026-10-01_10-00_abc123.gpx", "wrong month");
  put("/2026-1x/trip_2026-10-01_10-00_abc124.gpx", "x");
  CHECK_EQ(walk().size(), 0);
  CHECK_EQ(logtree_move_one(isOpen), LOG_MOVE_NONE);
}

static void a_card_that_fails_is_a_failure_not_an_empty_one() {
  freshCard();
  put("/trip_2026-11-01_10-00_abc123.gpx", "x");
  put("/2026-11", "a file where the folder should be");
  CHECK_EQ(logtree_move_one(isOpen), LOG_MOVE_FAILED);
  CHECK(find("trip_2026-11-01_10-00_abc123.gpx") == "/trip_2026-11-01_10-00_abc123.gpx");
  if (system("rm -rf ./card")) abort();
  LogWalk w;
  CHECK(!w.open());
  CHECK(w.failed() && !w.next());
  CHECK_EQ(logtree_move_one(isOpen), LOG_MOVE_FAILED);
  CHECK(find("bootlog.txt") == "(none)");
}

int main() {
  if (!mkdtemp(base) || chdir(base)) return 1;
  printf("test_logtree\n");
  TEST(only_dated_drive_logs_have_a_folder);
  TEST(a_card_of_logs_is_moved_and_none_is_lost);
  TEST(a_move_cut_off_by_a_power_loss_keeps_the_data);
  TEST(strange_folders_and_files_are_left_alone);
  TEST(a_card_that_fails_is_a_failure_not_an_empty_one);
  if (chdir("/") || rmdir(base)) printf("  (left %s)\n", base);
  TEST_SUMMARY();
}
