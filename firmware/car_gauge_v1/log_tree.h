// ============================================================================
// log_tree.h  —  finished logs in a folder per month ("/2026-12/"). FAT finds
// a file by reading its folder from the start, and with 400+ logs in the root
// every save took twice as long as with 100.
//
// The logger still writes in the root; a log is moved once it is closed and
// the car is off (sortLogs in logger.cpp). To the app and the server a log is
// its name alone. Everything here wants the SD lock held.
// ============================================================================
#pragma once
#include <dirent.h>
#include <stddef.h>

// The folder a log belongs in, "2026-12". False: it stays in the root.
bool logtree_folder(const char *name, char out[8]);

// Where a file is, as SD_MMC takes it. False if it is not on the card.
bool logtree_find(const char *name, char *path, size_t n);
long logtree_size(const char *name);          // -1 if it is not on the card

// A move cut off by a power loss leaves two entries for the same data:
// deleting either would free what the other still points to.
bool logtree_doubled(const char *name);

enum LogMove { LOG_MOVE_NONE, LOG_MOVE_DONE, LOG_MOVE_DOUBLE, LOG_MOVE_FAILED };
LogMove logtree_move_one(bool (*isOpen)(const char *name));

// Every file in the root and the month folders.
class LogWalk {
 public:
  LogWalk() = default;
  LogWalk(const LogWalk &) = delete;
  LogWalk &operator=(const LogWalk &) = delete;
  ~LogWalk() { if (dir_) closedir(dir_); }
  bool open();
  const char *next();                         // nullptr at the end, or failed()
  long size() const;                          // of the file next() gave
  bool failed() const { return failed_; }
 private:
  static constexpr int MAX_FOLDERS = 64;
  DIR *dir_ = nullptr;
  char folders_[MAX_FOLDERS][8];
  int count_ = 0, at_ = -1;                   // at_ -1: the root
  const char *name_ = nullptr;
  bool failed_ = false;
};
