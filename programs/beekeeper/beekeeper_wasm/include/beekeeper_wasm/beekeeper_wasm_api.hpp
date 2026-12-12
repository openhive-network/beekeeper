#pragma once

#include <core_minimal/beekeeper.hpp>
#include <core_minimal/wallet_storage.hpp>
#include <beekeeper_wasm/wasm_crypto_primitives.hpp>

#include <emscripten/val.h>

#include <string>
#include <vector>
#include <stdexcept>

namespace beekeeper_wasm {

/// wallet_storage implementation that delegates to a JS storage object.
/// The JS object must provide: save_fn, load_fn, list_dir_fn callbacks.
/// Optional try_save_fn / try_load_fn must never throw (the TS layer adds them):
/// they report failure as false / null, because a JS exception cannot be caught
/// in C++ and would fail an unlock that converts a legacy wallet.
/// Optional exists_fn (also added by the TS layer) answers scan_dir() for the
/// name exactly as save_fn would get it: true / false, or an error message.
class js_callback_storage final : public beekeeper_minimal::wallet_storage
{
public:
  /// @param storage  JS object: { save_fn, load_fn, list_dir_fn[, try_save_fn, try_load_fn, exists_fn] }
  explicit js_callback_storage(emscripten::val storage);

  void save(const std::string& name, const std::vector<char>& buffer) override;
  std::vector<char> load(const std::string& name) override;
  bool scan_dir(const std::string& wallet_name) override;
  bool try_save(const std::string& name, const std::vector<char>& buffer) override;
  std::optional<std::vector<char>> try_load(const std::string& name) override;

private:
  emscripten::val save_fn_;
  emscripten::val load_fn_;
  emscripten::val list_dir_fn_;
  emscripten::val try_save_fn_;
  emscripten::val try_load_fn_;
  emscripten::val exists_fn_;
};

/// Thin embind-friendly API that wraps core_minimal::beekeeper.
/// Methods return native types (string, bool, structs) or void.
/// Errors propagate as C++ exceptions (embind converts to JS exceptions).
class beekeeper_api final
{
public:
  /// @param storage         JS object: { save_fn, load_fn, list_dir_fn }
  /// @param crypto          JS object with async hash/AES/KDF methods
  /// @param unlock_timeout  Inactivity timeout in seconds (default 900)
  beekeeper_api(emscripten::val storage, emscripten::val crypto, uint32_t unlock_timeout);

  /// Same, with an explicit PBKDF2 work factor for newly encrypted wallets
  /// (0 = library default). Lets tests and constrained targets pick a
  /// lighter profile; decryption always honors the wallet header.
  beekeeper_api(emscripten::val storage, emscripten::val crypto, uint32_t unlock_timeout,
                uint32_t kdf_iterations);

  // ── session ──────────────────────────────────────────────

  std::string create_session(const std::string& salt);
  void close_session(const std::string& token);

  // ── wallet lifecycle ─────────────────────────────────────

  std::string create(const std::string& token, const std::string& wallet_name, const std::string& password, bool is_temporary);

  void open(const std::string& token, const std::string& wallet_name);
  void close(const std::string& token, const std::string& wallet_name);

  void lock(const std::string& token, const std::string& wallet_name);
  void lock_all(const std::string& token);
  void unlock(const std::string& token, const std::string& wallet_name, const std::string& password);
  void change_password(const std::string& token, const std::string& wallet_name, const std::string& password, const std::string& new_password);

  // ── key management ───────────────────────────────────────

  std::string import_key(const std::string& token, const std::string& wallet_name, const std::string& wif_key);
  void remove_key(const std::string& token, const std::string& wallet_name, const std::string& public_key);

  emscripten::val get_public_keys(const std::string& token, const std::string& wallet_name);

  // ── signing ──────────────────────────────────────────────

  std::string sign_digest(const std::string& token, const std::string& sig_digest, const std::string& public_key, const std::string& wallet_name);

  // ── encrypt / decrypt ────────────────────────────────────

  std::string encrypt_data(const std::string& token, const std::string& wallet_name,
                           const std::string& from_key, const std::string& to_key,
                           const std::string& content, double nonce);
  std::string decrypt_data(const std::string& token, const std::string& wallet_name,
                           const std::string& from_key, const std::string& to_key,
                           const std::string& encrypted_content);

  // ── query ────────────────────────────────────────────────

  bool has_matching_private_key(const std::string& token, const std::string& wallet_name, const std::string& public_key);
  bool has_wallet(const std::string& token, const std::string& wallet_name);
  beekeeper_minimal::session_info get_info(const std::string& token);

private:
  static constexpr const char* prefix_ = "STM";

  wasm_crypto_provider                   crypto_;
  js_callback_storage                    storage_;
  beekeeper_minimal::beekeeper           bk_;
};

} // namespace beekeeper_wasm
