#include <beekeeper_wasm/beekeeper_wasm_api.hpp>

#include <emscripten/val.h>

#include <stdexcept>

namespace beekeeper_wasm {

// ── js_callback_storage ───────────────────────────────────

namespace {

emscripten::val to_js_bytes(const std::vector<char>& buffer)
{
  auto js_uint8 = emscripten::val::global("Uint8Array").new_(buffer.size());
  auto mem_view = emscripten::val(emscripten::typed_memory_view(buffer.size(),
                    reinterpret_cast<const uint8_t*>(buffer.data())));
  js_uint8.call<void>("set", mem_view);
  return js_uint8;
}

std::vector<char> from_js_bytes(const emscripten::val& data)
{
  unsigned len = data["length"].as<unsigned>();
  std::vector<char> buf(len);
  emscripten::val(emscripten::typed_memory_view(len, reinterpret_cast<uint8_t*>(buf.data())))
    .call<void>("set", data);
  return buf;
}

// The storage callbacks get a wallet name through TextDecoder, which turns invalid
// UTF-8 (e.g. what a lone UTF-16 surrogate becomes on the way in) into U+FFFD and
// drops a leading U+FEFF. Such a name would reach the storage as another wallet's.
bool is_storable_name(const std::string& name)
{
  const auto* s = reinterpret_cast<const unsigned char*>(name.data());
  const size_t n = name.size();

  if (n >= 3 && s[0] == 0xEF && s[1] == 0xBB && s[2] == 0xBF)
    return false;

  // Well-formed UTF-8 (Unicode table 3-7): no overlong forms, surrogates or values above U+10FFFF
  for (size_t i = 0; i < n;)
  {
    const unsigned char c = s[i];
    if (c < 0x80)
    {
      ++i;
      continue;
    }

    size_t len = 0;
    unsigned char lo = 0x80, hi = 0xBF;  // range of the second byte
    if (c >= 0xC2 && c <= 0xDF)
      len = 2;
    else if (c >= 0xE0 && c <= 0xEF)
    {
      len = 3;
      if (c == 0xE0)
        lo = 0xA0;
      else if (c == 0xED)
        hi = 0x9F;
    }
    else if (c >= 0xF0 && c <= 0xF4)
    {
      len = 4;
      if (c == 0xF0)
        lo = 0x90;
      else if (c == 0xF4)
        hi = 0x8F;
    }
    else
      return false;

    if (n - i < len || s[i + 1] < lo || s[i + 1] > hi)
      return false;
    for (size_t k = 2; k < len; ++k)
      if (s[i + k] < 0x80 || s[i + k] > 0xBF)
        return false;
    i += len;
  }

  return true;
}

void check_wallet_name(const std::string& name)
{
  if (!is_storable_name(name))
    throw std::runtime_error("Invalid wallet name: it is not valid UTF-8 or starts with U+FEFF");
}

} // anonymous namespace

js_callback_storage::js_callback_storage(emscripten::val storage)
  : save_fn_(storage["save_fn"])
  , load_fn_(storage["load_fn"])
  , list_dir_fn_(storage["list_dir_fn"])
  , try_save_fn_(storage["try_save_fn"])
  , try_load_fn_(storage["try_load_fn"])
  , exists_fn_(storage["exists_fn"])
{
}

void js_callback_storage::save(const std::string& name, const std::vector<char>& buffer)
{
  save_fn_(std::string(name), to_js_bytes(buffer));
}

std::vector<char> js_callback_storage::load(const std::string& name)
{
  return from_js_bytes(load_fn_(std::string(name)));
}

bool js_callback_storage::try_save(const std::string& name, const std::vector<char>& buffer)
{
  if (try_save_fn_.isUndefined())
    return wallet_storage::try_save(name, buffer);

  return try_save_fn_(std::string(name), to_js_bytes(buffer)).as<bool>();
}

std::optional<std::vector<char>> js_callback_storage::try_load(const std::string& name)
{
  if (try_load_fn_.isUndefined())
    return wallet_storage::try_load(name);

  emscripten::val result = try_load_fn_(std::string(name));
  if (result.isNull() || result.isUndefined())
    return std::nullopt;
  return from_js_bytes(result);
}

bool js_callback_storage::scan_dir(const std::string& wallet_name)
{
  if (!exists_fn_.isUndefined())
  {
    emscripten::val exists = exists_fn_(std::string(wallet_name));
    if (exists.isTrue())
      return true;
    if (exists.isFalse())
      return false;
    // Not read as a boolean: undefined or 0 would let create replace a stored wallet
    throw std::runtime_error(exists.isString() ? exists.as<std::string>()
                                               : "The storage's exists_fn returned neither a boolean nor an error message");
  }

  emscripten::val result = list_dir_fn_();

  unsigned len = result["length"].as<unsigned>();
  for (unsigned i = 0; i < len; ++i)
    if (result[i].as<std::string>() == wallet_name)
      return true;
  return false;
}

// ── beekeeper_api ──────────────────────────────────────────

beekeeper_api::beekeeper_api(emscripten::val storage, emscripten::val crypto, uint32_t unlock_timeout)
  : beekeeper_api(std::move(storage), std::move(crypto), unlock_timeout, 0)
{
}

beekeeper_api::beekeeper_api(emscripten::val storage, emscripten::val crypto, uint32_t unlock_timeout,
                             uint32_t kdf_iterations)
  : crypto_(std::move(crypto), kdf_iterations)
  , storage_(std::move(storage))
  , bk_(crypto_, storage_, unlock_timeout)
{
}

// ── session ────────────────────────────────────────────────

std::string beekeeper_api::create_session(const std::string& /*salt*/)
{
  // salt is accepted for API compatibility but not used — tokens are
  // generated from cryptographically secure random bytes.
  return bk_.create_session();
}

void beekeeper_api::close_session(const std::string& token)
{
  bk_.close_session(token);
}

// ── wallet lifecycle ───────────────────────────────────────

std::string beekeeper_api::create(const std::string& token, const std::string& wallet_name, const std::string& password, bool is_temporary)
{
  bk_.validate_token(token);
  check_wallet_name(wallet_name);
  return bk_.create_wallet(token, wallet_name, password, is_temporary);
}

void beekeeper_api::open(const std::string& token, const std::string& wallet_name)
{
  bk_.validate_token(token);
  check_wallet_name(wallet_name);
  bk_.open_wallet(token, wallet_name);
}

void beekeeper_api::close(const std::string& token, const std::string& wallet_name)
{
  bk_.validate_token(token);
  bk_.close_wallet(token, wallet_name);
}

void beekeeper_api::lock(const std::string& token, const std::string& wallet_name)
{
  bk_.validate_token(token);
  bk_.lock(token, wallet_name);
}

void beekeeper_api::lock_all(const std::string& token)
{
  bk_.validate_token(token);
  bk_.lock_all(token);
}

void beekeeper_api::unlock(const std::string& token, const std::string& wallet_name, const std::string& password)
{
  bk_.validate_token(token);
  bk_.unlock(token, wallet_name, password);
}

void beekeeper_api::change_password(const std::string& token, const std::string& wallet_name, const std::string& password, const std::string& new_password)
{
  bk_.validate_token(token);
  bk_.change_password(token, wallet_name, password, new_password);
}

// ── key management ─────────────────────────────────────────

std::string beekeeper_api::import_key(const std::string& token, const std::string& wallet_name, const std::string& wif_key)
{
  bk_.validate_token(token);
  return bk_.import_key(token, wallet_name, wif_key, prefix_, true);
}

void beekeeper_api::remove_key(const std::string& token, const std::string& wallet_name, const std::string& public_key)
{
  bk_.validate_token(token);
  auto pk = crypto_.public_key_from_string(public_key, prefix_);
  bk_.remove_key(token, wallet_name, pk);
}

emscripten::val beekeeper_api::get_public_keys(const std::string& token, const std::string& wallet_name)
{
  bk_.validate_token(token);
  auto keys = bk_.get_public_keys(token, wallet_name);
  auto arr = emscripten::val::array();
  for (auto& kv : keys)
    arr.call<void>("push", crypto_.public_key_to_string(kv.first, kv.second.second));
  return arr;
}

// ── signing ────────────────────────────────────────────────

std::string beekeeper_api::sign_digest(const std::string& token, const std::string& sig_digest, const std::string& public_key, const std::string& wallet_name)
{
  bk_.validate_token(token);
  auto pk = crypto_.public_key_from_string(public_key, prefix_);
  auto digest = crypto_.digest_from_hex(sig_digest);
  auto sig = bk_.sign_digest(token, wallet_name, digest, pk, prefix_);
  return crypto_.signature_to_hex(sig);
}

// ── encrypt / decrypt ───────────────────────────────────────

std::string beekeeper_api::encrypt_data(const std::string& token, const std::string& wallet_name,
                                        const std::string& from_key, const std::string& to_key,
                                        const std::string& content, double nonce)
{
  bk_.validate_token(token);
  auto from_pk = crypto_.public_key_from_string(from_key, prefix_);
  auto to_pk = crypto_.public_key_from_string(to_key, prefix_);
  // JS number (double) preserves integers exactly up to 2^53, sufficient for
  // microsecond timestamps.  Previous uint32_t silently truncated 64-bit nonces.
  return bk_.encrypt_data(token, wallet_name, from_pk, to_pk, content, prefix_, static_cast<uint64_t>(nonce));
}

std::string beekeeper_api::decrypt_data(const std::string& token, const std::string& wallet_name,
                                        const std::string& from_key, const std::string& to_key,
                                        const std::string& encrypted_content)
{
  bk_.validate_token(token);
  auto from_pk = crypto_.public_key_from_string(from_key, prefix_);
  auto to_pk = crypto_.public_key_from_string(to_key, prefix_);
  return bk_.decrypt_data(token, wallet_name, from_pk, to_pk, encrypted_content, prefix_);
}

// ── query ──────────────────────────────────────────────────

bool beekeeper_api::has_matching_private_key(const std::string& token, const std::string& wallet_name, const std::string& public_key)
{
  bk_.validate_token(token);
  auto pk = crypto_.public_key_from_string(public_key, prefix_);
  return bk_.has_private_key(token, wallet_name, pk);
}

bool beekeeper_api::has_wallet(const std::string& token, const std::string& wallet_name)
{
  bk_.validate_token(token);
  return is_storable_name(wallet_name) && bk_.has_wallet(wallet_name);
}

beekeeper_minimal::session_info beekeeper_api::get_info(const std::string& token)
{
  bk_.validate_token(token);
  // Timeout is enforced by the TS layer (BeekeeperLockedWallet.unlocked getter).
  // No C++ check_timeout() here — WASM does not use C++ timers.
  return bk_.get_info(token);
}

} // namespace beekeeper_wasm
