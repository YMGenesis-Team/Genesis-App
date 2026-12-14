use serde::{Deserialize, Serialize};
use crate::YmApiError;

pub const OAUTH_CLIENT_ID: &str = "23cabbbdc6cd418abb4b39c32c41195d";
pub const OAUTH_CLIENT_SECRET: &str = "53bc75238f0c4d08a118e51fe9203300";
pub const OAUTH_AUTHORIZE_URL: &str =
    "https://oauth.yandex.ru/authorize?response_type=token&client_id=23cabbbdc6cd418abb4b39c32c41195d";
pub const OAUTH_DEVICE_CODE_URL: &str = "https://oauth.yandex.ru/device/code";
pub const OAUTH_TOKEN_URL: &str = "https://oauth.yandex.ru/token";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceCodeResponse {
    pub device_code: String,
    pub user_code: String,
    pub verification_url: String,
    pub interval: u64,
    pub expires_in: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum DevicePollResult {
    Pending,
    SlowDown,
    Authorized { access_token: String },
    Expired,
    Denied,
}

#[derive(Debug, Deserialize)]
struct TokenSuccess {
    access_token: String,
}

#[derive(Debug, Deserialize)]
struct TokenError {
    error: String,
    error_description: Option<String>,
}

pub fn oauth_authorize_url() -> &'static str {
    OAUTH_AUTHORIZE_URL
}

/// Extracts `access_token` from a Yandex OAuth redirect URL fragment (`#access_token=...&...`).
pub fn extract_token_from_redirect_url(url: &str) -> Option<String> {
    let fragment = url.split('#').nth(1)?;
    for pair in fragment.split('&') {
        let mut parts = pair.splitn(2, '=');
        if parts.next() == Some("access_token") {
            let token = parts.next()?.trim();
            if !token.is_empty() {
                return Some(token.to_string());
            }
        }
    }
    None
}

pub async fn request_device_code(
    http: &reqwest::Client,
    device_id: &str,
    device_name: &str,
) -> Result<DeviceCodeResponse, YmApiError> {
    let resp = http
        .post(OAUTH_DEVICE_CODE_URL)
        .form(&[
            ("client_id", OAUTH_CLIENT_ID),
            ("device_id", device_id),
            ("device_name", device_name),
        ])
        .send()
        .await?;

    let status = resp.status();
    if !status.is_success() {
        let text = resp.text().await.unwrap_or_default();
        return Err(YmApiError::Api {
            status: status.as_u16(),
            message: text,
        });
    }

    Ok(resp.json::<DeviceCodeResponse>().await?)
}

pub async fn poll_device_token(
    http: &reqwest::Client,
    device_code: &str,
) -> Result<DevicePollResult, YmApiError> {
    let resp = http
        .post(OAUTH_TOKEN_URL)
        .form(&[
            ("grant_type", "device_code"),
            ("code", device_code),
            ("client_id", OAUTH_CLIENT_ID),
            ("client_secret", OAUTH_CLIENT_SECRET),
        ])
        .send()
        .await?;

    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();

    if status.is_success() {
        let ok: TokenSuccess = serde_json::from_str(&text).map_err(|e| YmApiError::Api {
            status: status.as_u16(),
            message: format!("Invalid token JSON: {e}"),
        })?;
        return Ok(DevicePollResult::Authorized {
            access_token: ok.access_token,
        });
    }

    if let Ok(err) = serde_json::from_str::<TokenError>(&text) {
        return match err.error.as_str() {
            "authorization_pending" => Ok(DevicePollResult::Pending),
            "slow_down" => Ok(DevicePollResult::SlowDown),
            "expired_token" => Ok(DevicePollResult::Expired),
            "access_denied" => Ok(DevicePollResult::Denied),
            _ => Err(YmApiError::Api {
                status: status.as_u16(),
                message: err.error_description.unwrap_or(err.error),
            }),
        };
    }

    Err(YmApiError::Api {
        status: status.as_u16(),
        message: text,
    })
}
