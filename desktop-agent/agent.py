from flask import Flask, request, jsonify
from flask_cors import CORS
import pywhatkit
import threading
import re

app = Flask(__name__)
CORS(app)

send_lock = threading.Lock()


@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "success": True,
        "message": "MsgMate AI Desktop Agent Running"
    })


@app.route("/health", methods=["GET"])
def health():
    return jsonify({
        "success": True,
        "agent": "online"
    })


@app.route("/prepare-message", methods=["POST"])
def prepare_message():

    if not send_lock.acquire(blocking=False):
        return jsonify({
            "success": False,
            "message": "Another operation is running."
        }), 409

    try:
        data = request.get_json(silent=True) or {}

        phone = str(data.get("phone", "")).strip()
        message = str(data.get("message", "")).strip()

        approved = data.get("approved") is True
        consent = data.get("consent") is True

        if not approved:
            return jsonify({
                "success": False,
                "message": "Approve the message first."
            }), 400

        if not consent:
            return jsonify({
                "success": False,
                "message": "Confirm recipient consent first."
            }), 400

        if not message:
            return jsonify({
                "success": False,
                "message": "Message cannot be empty."
            }), 400

        clean_phone = re.sub(r"\D", "", phone)

        if len(clean_phone) == 10:
            clean_phone = "91" + clean_phone

        if len(clean_phone) != 12 or not clean_phone.startswith("91"):
            return jsonify({
                "success": False,
                "message": "Invalid Indian phone number."
            }), 400

        clean_phone = "+" + clean_phone

        print("Preparing WhatsApp message...", flush=True)

        pywhatkit.sendwhatmsg_instantly(
            phone_no=clean_phone,
            message=message,
            wait_time=20,
            tab_close=False
        )

        return jsonify({
            "success": True,
            "message": "Message prepared in WhatsApp Web. Review and manually send it."
        })

    except Exception as error:
        print("Agent error:", str(error), flush=True)

        return jsonify({
            "success": False,
            "message": str(error)
        }), 500

    finally:
        send_lock.release()


if __name__ == "__main__":
    print("Starting MsgMate AI Desktop Agent...")

    app.run(
        host="127.0.0.1",
        port=5050,
        debug=False,
        use_reloader=False
    )