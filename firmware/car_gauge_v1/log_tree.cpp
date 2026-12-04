// ============================================================================
// log_tree.cpp  —  see log_tree.h. Plain POSIX, so tests/test_logtree.cpp runs
// it on a folder of the PC.
// ============================================================================
#include "log_tree.h"
#include "calc.h"
#include "logcrypt.h"
#include <errno.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>

#ifndef LOGTREE_BASE
#define LOGTREE_BASE "/sdcard"
#endif

static const char DOUBLE_SUFFIX[] = ".dup";
static constexpr size_t PATH_LEN = sizeof(LOGTREE_BASE) + 80;

static bool isMonth(const char *s) {
  for (int i = 0; i < 7; i++)
    if (i == 4 ? s[i] != '-' : s[i] < '0' || s[i] > '9') return false;
  return true;
}

static long sizeOf(const char *path) {
  char full[PATH_LEN];
  snprintf(full, sizeof(full), "%s%s", LOGTREE_BASE, path);
  struct stat st;
  return stat(full, &st) == 0 && !S_ISDIR(st.st_mode) ? (long)st.st_size : -1;
}

bool logtree_folder(const char *name, char out[8]) {
  if (!calc_is_drive_log(name, LOGCRYPT_SUFFIX)) return false;
  const char *d = strchr(name, '_') + 1;
  if (!isMonth(d) || d[7] != '-') return false;
  memcpy(out, d, 7);
  out[7] = '\0';
  return true;
}

bool logtree_find(const char *name, char *path, size_t n) {
  char folder[8];
  if (logtree_folder(name, folder)) {
    snprintf(path, n, "/%s/%s", folder, name);
    if (sizeOf(path) >= 0) return true;
  }
  snprintf(path, n, "/%s", name);
  return sizeOf(path) >= 0;
}

long logtree_size(const char *name) {
  char path[80];
  return logtree_find(name, path, sizeof(path)) ? sizeOf(path) : -1;
}

bool logtree_doubled(const char *name) {
  char folder[8], path[80];
  if (!logtree_folder(name, folder)) return false;
  snprintf(path, sizeof(path), "/%s/%s", folder, name);
  if (sizeOf(path) < 0) return false;
  snprintf(path, sizeof(path), "/%s", name);
  return sizeOf(path) >= 0;
}

LogMove logtree_move_one(bool (*isOpen)(const char *name)) {
  char name[CALC_SAFE_NAME_MAX + 1] = "", folder[8];
  DIR *dir = opendir(LOGTREE_BASE);
  if (!dir) return LOG_MOVE_FAILED;
  errno = 0;
  while (struct dirent *e = readdir(dir)) {
    if (e->d_type == DT_DIR || strlen(e->d_name) >= sizeof(name) ||
        !logtree_folder(e->d_name, folder) || isOpen(e->d_name)) continue;
    strcpy(name, e->d_name);
    break;
  }
  const bool readFailed = !name[0] && errno != 0;
  closedir(dir);
  if (!name[0]) return readFailed ? LOG_MOVE_FAILED : LOG_MOVE_NONE;

  char from[PATH_LEN], to[PATH_LEN + sizeof(DOUBLE_SUFFIX)];
  snprintf(from, sizeof(from), "%s/%s", LOGTREE_BASE, name);
  if (logtree_doubled(name)) {
    snprintf(to, sizeof(to), "%s%s", from, DOUBLE_SUFFIX);
    return rename(from, to) == 0 ? LOG_MOVE_DOUBLE : LOG_MOVE_FAILED;
  }
  snprintf(to, sizeof(to), "%s/%s", LOGTREE_BASE, folder);
  struct stat st;
  if (stat(to, &st) != 0 && mkdir(to, 0777) != 0) return LOG_MOVE_FAILED;
  snprintf(to, sizeof(to), "%s/%s/%s", LOGTREE_BASE, folder, name);
  return rename(from, to) == 0 ? LOG_MOVE_DONE : LOG_MOVE_FAILED;
}

bool LogWalk::open() {
  dir_ = opendir(LOGTREE_BASE);
  failed_ = !dir_;
  return !failed_;
}

const char *LogWalk::next() {
  name_ = nullptr;
  while (dir_ && !failed_) {
    errno = 0;
    struct dirent *e = readdir(dir_);
    if (!e) {
      failed_ = errno != 0;
      closedir(dir_);
      dir_ = nullptr;
      if (failed_ || ++at_ >= count_) break;
      char path[PATH_LEN];
      snprintf(path, sizeof(path), "%s/%s", LOGTREE_BASE, folders_[at_]);
      dir_ = opendir(path);
      failed_ = !dir_;
      continue;
    }
    const char *n = e->d_name;
    const size_t len = strlen(n);
    if (e->d_type == DT_DIR) {
      if (at_ >= 0 || len != 7 || !isMonth(n)) continue;
      if (count_ == MAX_FOLDERS) { failed_ = true; break; }
      strcpy(folders_[count_++], n);
      continue;
    }
    const size_t dl = sizeof(DOUBLE_SUFFIX) - 1;
    if (len > dl && !strcmp(n + len - dl, DOUBLE_SUFFIX)) continue;
    char folder[8];
    if (at_ >= 0 && (!logtree_folder(n, folder) || strcmp(folder, folders_[at_]))) continue;
    return name_ = n;
  }
  return nullptr;
}

long LogWalk::size() const {
  if (!name_) return -1;
  char path[80];
  if (at_ >= 0) snprintf(path, sizeof(path), "/%s/%s", folders_[at_], name_);
  else          snprintf(path, sizeof(path), "/%s", name_);
  return sizeOf(path);
}
