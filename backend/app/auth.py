# app/auth.py
import base64
import hashlib
import hmac
import json
import os
import time
from typing import Optional

import bcrypt
from dotenv import load_dotenv
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .database import get_db
from .models import User

load_dotenv()

# The Pepper stays hidden on your backend host, never sent to the browser
SECRET_PEPPER = os.getenv("WHARF_PEPPER", "CyberSec@WharfIntel2026!Pepper")
JWT_SECRET = os.getenv("JWT_SECRET", SECRET_PEPPER)
JWT_TTL_SECONDS = int(os.getenv("JWT_TTL_SECONDS", "86400"))

security_scheme = HTTPBearer(auto_error=False)


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode((data + padding).encode("ascii"))


def normalize_role(raw_role: Optional[str], username: Optional[str] = None) -> str:
    """Map legacy or stored roles onto the canonical 'user' | 'admin' roles."""
    if username == "admin":
        return "admin"
    if not raw_role or raw_role.lower() in ("commander", "instructor"):
        return "user"
    role = raw_role.lower()
    return role if role in ("user", "admin") else "user"


def create_access_token(user_id: int, username: str, role: str) -> str:
    """Create a signed HS256 JWT for authenticated sessions."""
    now = int(time.time())
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    payload = _b64url_encode(
        json.dumps(
            {
                "sub": username,
                "uid": user_id,
                "role": role,
                "iat": now,
                "exp": now + JWT_TTL_SECONDS,
            },
            separators=(",", ":"),
        ).encode("utf-8")
    )
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = hmac.new(JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> dict:
    """Verify and decode an HS256 JWT, raising HTTP 401 on invalid or expired tokens."""
    try:
        parts = token.split(".")
        if len(parts) != 3:
            raise ValueError("Invalid token format")
        header_b64, payload_b64, sig_b64 = parts
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            raise ValueError("Invalid token signature")
        claims = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if int(claims.get("exp", 0)) < int(time.time()):
            raise ValueError("Token expired")
        return claims
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Resolve and verify the authenticated User from the Authorization Bearer token."""
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    claims = decode_access_token(credentials.credentials)
    user = None
    if claims.get("uid") is not None:
        user = db.query(User).filter(User.id == claims["uid"]).first()
    if not user and claims.get("sub"):
        user = db.query(User).filter(User.username == claims["sub"]).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated account no longer exists",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Restrict access to users with the 'admin' role."""
    if normalize_role(getattr(current_user, "role", None), current_user.username) != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin clearance required",
        )
    return current_user


def get_password_hash(password: str):
    # 1. Combine password and pepper, then convert to bytes
    pwd_bytes = (password + SECRET_PEPPER).encode('utf-8')
    
    # 2. Generate a secure salt and hash the password
    salt = bcrypt.gensalt()
    hashed_bytes = bcrypt.hashpw(pwd_bytes, salt)
    
    # 3. Return as a normal string to save in PostgreSQL
    return hashed_bytes.decode('utf-8')

def verify_password(plain_password: str, hashed_password: str):
    # 1. Combine the login attempt with the pepper
    pwd_bytes = (plain_password + SECRET_PEPPER).encode('utf-8')
    
    # 2. Convert the stored database hash back to bytes
    hash_bytes = hashed_password.encode('utf-8')
    
    # 3. Let bcrypt safely compare them
    return bcrypt.checkpw(pwd_bytes, hash_bytes)