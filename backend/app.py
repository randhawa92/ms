
import pywhatkit
import threading
import os
import re
import requests
import pandas as pd

from flask import Flask, request, jsonify
from flask_cors import CORS
from dotenv import load_dotenv
from werkzeug.serving import run_simple

load_dotenv()

app = Flask(__name__)
CORS(app)

whatsapp_lock = threading.Lock()

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_MODEL = "openai/gpt-oss-120b"
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"


# HOME ROUTE

@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "success": True,
        "message": "MsgMate AI Backend Running"
    })


# PHONE VALIDATION

def find_phone_column(columns):
    possible_names = [
        "phone", "phone number", "mobile",
        "mobile number", "contact",
        "contact number", "number",
        "whatsapp", "whatsapp number"
    ]

    for column in columns:
        if str(column).strip().lower() in possible_names:
            return column

    return None


def validate_phone(value):
    if pd.isna(value):
        return False

    phone = str(value).strip()
    phone = re.sub(r"[+\-\s()]", "", phone)

    if phone.endswith(".0"):
        phone = phone[:-2]

    return bool(
        re.fullmatch(r"[6-9]\d{9}", phone)
        or re.fullmatch(r"91[6-9]\d{9}", phone)
    )


# EXCEL UPLOAD

@app.route("/upload-excel", methods=["POST"])
def upload_excel():
    try:
        if "file" not in request.files:
            return jsonify({
                "success": False,
                "message": "Excel file is required"
            }), 400

        file = request.files["file"]

        if not file.filename.lower().endswith((".xlsx", ".xls")):
            return jsonify({
                "success": False,
                "message": "Only XLS and XLSX files are allowed"
            }), 400

        df = pd.read_excel(file, dtype=str).fillna("")

        if df.empty:
            return jsonify({
                "success": False,
                "message": "Excel file is empty"
            }), 400

        phone_column = find_phone_column(df.columns)

        if not phone_column:
            return jsonify({
                "success": False,
                "message": "Phone number column not found"
            }), 400

        valid_records = []
        invalid_records = []

        for index, row in df.iterrows():
            record = row.to_dict()
            record["_row_number"] = int(index) + 2

            if validate_phone(record.get(phone_column)):
                valid_records.append(record)
            else:
                invalid_records.append({
                    "row": int(index) + 2,
                    "phone": record.get(phone_column),
                    "reason": "Invalid or missing phone number"
                })

        return jsonify({
            "success": True,
            "phone_column": phone_column,
            "total_rows": len(df),
            "valid_count": len(valid_records),
            "invalid_count": len(invalid_records),
            "columns": list(df.columns),
            "valid_records": valid_records,
            "invalid_records": invalid_records
        })

    except Exception as e:
        print("EXCEL ERROR:", str(e), flush=True)

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500


# AI MESSAGE GENERATION

def generate_ai_message(record, instruction):

    if not GROQ_API_KEY:
        raise Exception("Groq API key missing in .env")

    student_data = {
        key: value
        for key, value in record.items()
        if key != "_row_number"
        and key.strip().lower() not in [
            "phone", "phone number", "mobile",
            "mobile number", "contact",
            "contact number", "number",
            "whatsapp", "whatsapp number"
        ]
    }

    prompt = f"""
Create one personalized message using the student information below.

Message purpose:
{instruction}

Student information:
{student_data}

Rules:
- Use only the information provided.
- Do not invent information.
- Keep the message polite and professional.
- Return only the message.
"""

    response = requests.post(
        GROQ_URL,
        headers={
            "Authorization": f"Bearer {GROQ_API_KEY}",
            "Content-Type": "application/json"
        },
        json={
            "model": GROQ_MODEL,
            "messages": [
                {
                    "role": "system",
                    "content": "You are a professional student communication assistant."
                },
                {
                    "role": "user",
                    "content": prompt
                }
            ],
            "temperature": 0.7,
            "max_completion_tokens": 300
        },
        timeout=60
    )

    if response.status_code != 200:
        raise Exception(
            f"Groq API error: {response.status_code} {response.text}"
        )

    message = response.json()["choices"][0]["message"]["content"].strip()

    if not message:
        raise Exception("AI returned an empty message")

    return message


# GENERATE MESSAGES ROUTE

@app.route("/generate-messages", methods=["POST"])
def generate_messages():
    try:
        data = request.get_json(silent=True) or {}

        records = data.get("records", [])
        instruction = data.get("instruction", "").strip()
        phone_column = data.get("phone_column")

        if not GROQ_API_KEY:
            return jsonify({
                "success": False,
                "message": "Groq API key missing in backend .env"
            }), 500

        if not records or not instruction:
            return jsonify({
                "success": False,
                "message": "Records and instruction are required"
            }), 400

        if len(records) > 100:
            return jsonify({
                "success": False,
                "message": "Maximum 100 records allowed"
            }), 400

        generated_records = []
        failed_records = []

        for record in records:
            try:
                message = generate_ai_message(record, instruction)

                generated_records.append({
                    **record,
                    "generated_message": message
                })

            except Exception as e:
                failed_records.append({
                    "row": record.get("_row_number"),
                    "error": str(e)
                })

        return jsonify({
            "success": True,
            "total_records": len(records),
            "generated_count": len(generated_records),
            "failed_count": len(failed_records),
            "phone_column": phone_column,
            "generated_records": generated_records,
            "failed_records": failed_records
        })

    except Exception as e:
        print("GENERATION ERROR:", str(e), flush=True)

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500


# WHATSAPP ROUTE

@app.route("/send-whatsapp", methods=["POST"])
def send_whatsapp():

    print("\n========== WHATSAPP REQUEST ==========", flush=True)

    if not whatsapp_lock.acquire(blocking=False):
        print("Another operation is running", flush=True)

        return jsonify({
            "success": False,
            "message": "Another WhatsApp operation is running"
        }), 409

    try:
        data = request.get_json(silent=True) or {}

        phone = str(data.get("phone", "")).strip()
        message = str(data.get("message", "")).strip()

        approved = data.get("approved") is True
        consent = data.get("consent") is True

        print("API ROUTE HIT", flush=True)
        print("Phone received:", phone, flush=True)

        if not phone or not message:
            return jsonify({
                "success": False,
                "message": "Phone and message are required"
            }), 400

        if not approved or not consent:
            return jsonify({
                "success": False,
                "message": "Approval and recipient consent are required"
            }), 403

        if not validate_phone(phone):
            return jsonify({
                "success": False,
                "message": "Invalid phone number"
            }), 400

        clean_phone = re.sub(r"[+\-\s()]", "", phone)

        if clean_phone.endswith(".0"):
            clean_phone = clean_phone[:-2]

        if len(clean_phone) == 10:
            clean_phone = "+91" + clean_phone
        else:
            clean_phone = "+" + clean_phone

        print("Normalized phone:", clean_phone, flush=True)
        print("Starting WhatsApp automation...", flush=True)

        # Opens WhatsApp Web and prepares the message.
        # The user must review and manually send it.
        pywhatkit.sendwhatmsg_instantly(
            phone_no=clean_phone,
            message=message,
            wait_time=20,
            tab_close=False
        )

        print("PyWhatKit function returned.", flush=True)

        return jsonify({
            "success": True,
            "message": "WhatsApp Web automation initiated. Review and manually send the message; delivery is not confirmed."
        })

    except Exception as e:
        print("WHATSAPP ERROR:", repr(e), flush=True)

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        whatsapp_lock.release()


# RUN SERVER

if __name__ == "__main__":

    print("Starting MsgMate AI Backend...", flush=True)

    run_simple(
        "0.0.0.0",
        5000,
        app,
        use_reloader=False
    )