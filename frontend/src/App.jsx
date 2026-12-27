import { useState } from "react";
import axios from "axios";
import "./App.css";

const API_URL = "import.meta.env.VITE_API_URL";

function App() {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [error, setError] = useState("");
  const [excelData, setExcelData] = useState(null);

  const [instruction, setInstruction] = useState("");
  const [generatedData, setGeneratedData] = useState(null);
  const [generationError, setGenerationError] = useState("");

  const [editingIndex, setEditingIndex] = useState(null);
  const [editText, setEditText] = useState("");
  const [regeneratingIndex, setRegeneratingIndex] = useState(null);

  const [sendingIndex, setSendingIndex] = useState(null);

  // UPLOAD EXCEL

  const checkDesktopAgent = async () => {
  try {
    const response = await axios.get(
      "http://127.0.0.1:5050/health"
    );

    alert("Desktop Agent Connected!");
    console.log(response.data);

  } catch (error) {
    alert("Desktop Agent Not Connected!");
    console.error(error);
  }
};

  const uploadExcel = async () => {
    if (!file || sendingIndex !== null) return;

    setLoading(true);
    setError("");
    setExcelData(null);
    setGeneratedData(null);
    setGenerationError("");

    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await axios.post(
        `${API_URL}/upload-excel`,
        formData
      );

      setExcelData(response.data);

    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.message ||
        "Unable to upload Excel file"
      );

    } finally {
      setLoading(false);
    }
  };

  // GENERATE MESSAGES

  const generateMessages = async () => {
    if (
      !excelData ||
      excelData.valid_records.length === 0 ||
      sendingIndex !== null
    ) {
      return;
    }

    if (!instruction.trim()) {
      setGenerationError("Please enter your message instruction.");
      return;
    }

    setGenerating(true);
    setGenerationError("");
    setGeneratedData(null);
    setEditingIndex(null);

    try {
      const response = await axios.post(
        `${API_URL}/generate-messages`,
        {
          instruction,
          phone_column: excelData.phone_column,
          records: excelData.valid_records
        }
      );

      const result = response.data;

      setGeneratedData({
        ...result,
        generated_records: (result.generated_records || []).map(
          (record) => ({
            ...record,
            approved: true,
            consentConfirmed: true,
            queueStatus: "not_queued",
            sendError: ""
          })
        )
      });

    } catch (err) {
      setGenerationError(
        err.response?.data?.message ||
        err.message ||
        "Unable to generate messages"
      );

    } finally {
      setGenerating(false);
    }
  };

  // EDIT MESSAGE

  const startEditing = (index, message) => {
    setEditingIndex(index);
    setEditText(message);
    setGenerationError("");
  };

  const saveMessage = (index) => {
    if (!editText.trim()) {
      setGenerationError("Message cannot be empty.");
      return;
    }

    setGeneratedData((previous) => ({
      ...previous,
      generated_records: previous.generated_records.map(
        (record, i) =>
          i === index
            ? {
                ...record,
                generated_message: editText.trim(),
                approved: false,
                consentConfirmed: false,
                queueStatus: "not_queued",
                sendError: ""
              }
            : record
      )
    }));

    setEditingIndex(null);
    setEditText("");
    setGenerationError("");
  };

  const cancelEditing = () => {
    setEditingIndex(null);
    setEditText("");
  };

  // APPROVAL

  const toggleApproval = (index) => {
    if (sendingIndex !== null) return;

    setGeneratedData((previous) => ({
      ...previous,
      generated_records: previous.generated_records.map(
        (record, i) =>
          i === index
            ? {
                ...record,
                approved: !record.approved,
                queueStatus: "not_queued",
                sendError: ""
              }
            : record
      )
    }));
  };

  // RECIPIENT CONSENT

  const toggleConsent = (index, checked) => {
    if (sendingIndex !== null) return;

    setGeneratedData((previous) => ({
      ...previous,
      generated_records: previous.generated_records.map(
        (record, i) =>
          i === index
            ? {
                ...record,
                consentConfirmed: checked,
                queueStatus: "not_queued",
                sendError: ""
              }
            : record
      )
    }));
  };

  // REGENERATE MESSAGE

  const regenerateMessage = async (index) => {
    if (!instruction.trim()) {
      setGenerationError(
        "Please enter a message instruction first."
      );
      return;
    }

    if (sendingIndex !== null) return;

    const record = generatedData.generated_records[index];

    setRegeneratingIndex(index);
    setGenerationError("");

    try {
      const response = await axios.post(
        `${API_URL}/generate-messages`,
        {
          instruction,
          phone_column: excelData.phone_column,
          records: [record]
        }
      );

      const result = response.data;

      if (!result.generated_records?.length) {
        throw new Error(
          result.failed_records?.[0]?.error ||
          "Unable to regenerate this message"
        );
      }

      const newMessage =
        result.generated_records[0].generated_message;

      setGeneratedData((previous) => ({
        ...previous,
        generated_records: previous.generated_records.map(
          (item, i) =>
            i === index
              ? {
                  ...item,
                  generated_message: newMessage,
                  approved: false,
                  consentConfirmed: false,
                  queueStatus: "not_queued",
                  sendError: ""
                }
              : item
        )
      }));

      setEditingIndex(null);
      setEditText("");

    } catch (err) {
      setGenerationError(
        err.response?.data?.message ||
        err.message ||
        "Unable to regenerate message"
      );

    } finally {
      setRegeneratingIndex(null);
    }
  };

  // SEND INDIVIDUAL MESSAGE

  
const sendMessage = async (index) => {
  if (sendingIndex !== null) return;

  const record = generatedData?.generated_records?.[index];

  if (!record) {
    setGenerationError("Message record not found.");
    return;
  }

  if (record.approved !== true) {
    setGenerationError("Please approve this message first.");
    return;
  }

  if (record.consentConfirmed !== true) {
    setGenerationError("Please confirm recipient consent first.");
    return;
  }

  if (record.queueStatus === "completed") return;

  const phone = record[excelData.phone_column];
  const message = record.generated_message?.trim();

  if (!phone || !message) {
    setGenerationError("Phone number or message is missing.");
    return;
  }

  setSendingIndex(index);
  setGenerationError("");

  setGeneratedData((previous) => ({
    ...previous,
    generated_records: previous.generated_records.map(
      (item, i) =>
        i === index
          ? {
              ...item,
              queueStatus: "processing",
              sendError: ""
            }
          : item
    )
  }));

  try {
    const response = await axios.post(
      "http://127.0.0.1:5050/prepare-message",
      {
        phone: String(phone),
        message,
        approved: record.approved === true,
        consent: record.consentConfirmed === true
      },
      {
        headers: {
          "Content-Type": "application/json"
        },
        timeout: 120000
      }
    );

    console.log("DESKTOP AGENT RESPONSE:", response.data);

    if (!response.data.success) {
      throw new Error(
        response.data.message || "Message preparation failed."
      );
    }

    setGeneratedData((previous) => ({
      ...previous,
      generated_records: previous.generated_records.map(
        (item, i) =>
          i === index
            ? {
                ...item,
                queueStatus: "prepared",
                sendError: response.data.message
              }
            : item
      )
    }));

  } catch (err) {
    console.error("DESKTOP AGENT ERROR:", err);

    const errorMessage =
      err.response?.data?.message ||
      err.message ||
      "Unable to prepare message.";

    setGeneratedData((previous) => ({
      ...previous,
      generated_records: previous.generated_records.map(
        (item, i) =>
          i === index
            ? {
                ...item,
                queueStatus: "failed",
                sendError: errorMessage
              }
            : item
      )
    }));

    setGenerationError(errorMessage);

  } finally {
    setSendingIndex(null);
  }
};


  // COUNTS

  const records = generatedData?.generated_records || [];

  const approvedCount = records.filter(
    (record) => record.approved === true
  ).length;

  const pendingCount = records.filter(
    (record) => record.approved !== true
  ).length;

  const completedCount = records.filter(
    (record) => record.queueStatus === "completed"
  ).length;

  const failedCount = records.filter(
    (record) => record.queueStatus === "failed"
  ).length;

  const readyCount = records.filter(
    (record) =>
      record.approved === true &&
      record.consentConfirmed === true &&
      record.queueStatus !== "completed"
  ).length;

  // UI

  return (
    <div className="app">

    <button
      onClick={checkDesktopAgent}
      className="generate-btn"
      style={{ margin: "20px" }}
    >
      Check Desktop Agent
    </button>

      <header className="navbar">
        <div className="logo">
          <span className="logo-icon">M</span>
          <span>
            MsgMate<span className="yellow"> AI</span>
          </span>
        </div>

        <div className="status">
          <span className="status-dot"></span>
          {sendingIndex !== null
            ? "Sending Message..."
            : "Ready"}
        </div>
      </header>

      <main className="main">

        <div className="heading">
          <span className="eyebrow">
            SMART MESSAGING PLATFORM
          </span>

          <h1>
            Messages, <span>made personal.</span>
          </h1>

          <p>
            Upload your Excel file. Generate personalized messages.
            Review and send messages individually.
          </p>
        </div>

        <section className="workspace">

          {/* STEP 01 */}

          <div className="section-title">
            <div>
              <span className="step">01</span>
              <h2>Upload Excel File</h2>
            </div>

            <span className="file-type">XLSX / XLS</span>
          </div>

          <label className="upload-box">
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={(e) => {
                setFile(e.target.files[0]);
                setExcelData(null);
                setGeneratedData(null);
                setError("");
                setGenerationError("");
              }}
            />

            <div className="upload-icon">↑</div>

            <h3>
              {file ? file.name : "Drop your Excel file here"}
            </h3>

            <p>
              {file
                ? "File selected successfully"
                : "or click to browse files"}
            </p>

            <span className="browse-btn">Browse Files</span>
          </label>

          {error && (
            <p className="error-message">{error}</p>
          )}

          {/* STEP 02 */}

          <div className="section-title second">
            <div>
              <span className="step">02</span>
              <h2>Read Excel Data</h2>
            </div>
          </div>

          <button
            className="generate-btn"
            onClick={uploadExcel}
            disabled={!file || loading || sendingIndex !== null}
          >
            {loading ? "Reading Excel..." : "↑ Upload & Read Excel"}
          </button>

          {/* STEP 03 */}

          {excelData && (
            <>
              <div className="section-title second">
                <div>
                  <span className="step">03</span>
                  <h2>Excel Data Preview</h2>
                </div>

                <span className="preview-count">
                  {excelData.total_rows} Rows
                </span>
              </div>

              <div className="data-info">
                <p>
                  Detected Phone Column:{" "}
                  <strong>{excelData.phone_column}</strong>
                </p>

                <p>Available Columns</p>

                <div className="column-list">
                  {excelData.columns.map((column, index) => (
                    <span key={index}>{column}</span>
                  ))}
                </div>
              </div>

              <div className="validation-stats">
                <div>
                  <h3>{excelData.valid_count}</h3>
                  <p>Valid Numbers</p>
                </div>

                <div>
                  <h3>{excelData.invalid_count}</h3>
                  <p>Invalid Numbers</p>
                </div>
              </div>

              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      {excelData.columns.map((column, index) => (
                        <th key={index}>{column}</th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {excelData.valid_records
                      .slice(0, 10)
                      .map((row, index) => (
                        <tr key={index}>
                          {excelData.columns.map((column, i) => (
                            <td key={i}>
                              {String(row[column] ?? "")}
                            </td>
                          ))}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>

              <p className="table-note">
                Showing first 10 valid records.
              </p>

              {excelData.invalid_records.length > 0 && (
                <div className="invalid-list">
                  <h3>Invalid Records</h3>

                  {excelData.invalid_records
                    .slice(0, 10)
                    .map((item, index) => (
                      <p key={index}>
                        Row {item.row}:{" "}
                        {item.phone || "Missing number"}
                        {" — "}
                        {item.reason}
                      </p>
                    ))}
                </div>
              )}
            </>
          )}

          {/* STEP 04 */}

          <div className="section-title second">
            <div>
              <span className="step">04</span>
              <h2>Generate Messages</h2>
            </div>
          </div>

          <div className="instruction-box">
            <label htmlFor="message-instruction">
              Message Instruction
            </label>

            <textarea
              id="message-instruction"
              placeholder="Example: Write a polite message informing students about tomorrow's Python class."
              value={instruction}
              onChange={(e) => {
                setInstruction(e.target.value);
                setGenerationError("");
              }}
              disabled={!excelData || generating || sendingIndex !== null}
              rows={4}
            />

            <p>
              Tell AI what type of message you want to create.
            </p>
          </div>

          {generationError && (
            <p className="error-message">
              {generationError}
            </p>
          )}

          <button
            className="generate-btn"
            onClick={generateMessages}
            disabled={
              !excelData ||
              excelData.valid_count === 0 ||
              generating ||
              sendingIndex !== null
            }
          >
            {generating
              ? "✦ Generating Messages..."
              : "✦ Generate Personalized Messages"}
          </button>

          {/* STEP 05 */}

          <div className="section-title second">
            <div>
              <span className="step">05</span>
              <h2>Message Management</h2>
            </div>

            <span className="preview-count">
              {generatedData?.generated_count || 0} Messages
            </span>
          </div>

          {generatedData ? (
            <>
              <div className="validation-stats">
                <div>
                  <h3>{approvedCount}</h3>
                  <p>Approved</p>
                </div>

                <div>
                  <h3>{pendingCount}</h3>
                  <p>Pending Review</p>
                </div>

                <div>
                  <h3>{completedCount}</h3>
                  <p>Processed</p>
                </div>

                <div>
                  <h3>{failedCount}</h3>
                  <p>Failed</p>
                </div>
              </div>

              <div className="message-list">
                {records.map((record, index) => (
                  <div className="message-card" key={index}>

                    <div className="message-card-header">
                      <h3>
                        {record.Name || `Student ${index + 1}`}
                      </h3>

                      <span>Row {record._row_number}</span>
                    </div>

                    <p className="message-phone">
                      {record[excelData.phone_column]}
                    </p>

                    <div className="message-status">
                      {record.approved ? (
                        <span className="approved-label">
                          ✓ Approved
                        </span>
                      ) : (
                        <span className="pending-label">
                          ● Pending Review
                        </span>
                      )}
                    </div>

                    <label className="consent-option">
                      <input
                        type="checkbox"
                        checked={record.consentConfirmed === true}
                        onChange={(e) =>
                          toggleConsent(index, e.target.checked)
                        }
                        disabled={
                          sendingIndex !== null ||
                          record.queueStatus === "completed"
                        }
                      />

                      I confirm that the recipient has agreed to receive messages.
                    </label>

                    {editingIndex === index ? (
                      <>
                        <textarea
                          className="edit-message"
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          rows={5}
                        />

                        <div className="message-actions">
                          <button
                            className="save-btn"
                            onClick={() => saveMessage(index)}
                          >
                            Save Changes
                          </button>

                          <button
                            className="cancel-btn"
                            onClick={cancelEditing}
                          >
                            Cancel
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="message-content">
                          {record.generated_message}
                        </div>

                        <div className="message-actions">

                          <button
                            className="edit-btn"
                            onClick={() =>
                              startEditing(
                                index,
                                record.generated_message
                              )
                            }
                            disabled={
                              sendingIndex !== null ||
                              regeneratingIndex !== null ||
                              record.queueStatus === "completed"
                            }
                          >
                            ✎ Edit
                          </button>

                          <button
                            className="regenerate-btn"
                            onClick={() => regenerateMessage(index)}
                            disabled={
                              sendingIndex !== null ||
                              regeneratingIndex !== null ||
                              record.queueStatus === "completed"
                            }
                          >
                            {regeneratingIndex === index
                              ? "Regenerating..."
                              : "↻ Regenerate"}
                          </button>

                          <button
                            className={
                              record.approved
                                ? "unapprove-btn"
                                : "approve-btn"
                            }
                            onClick={() => toggleApproval(index)}
                            disabled={
                              sendingIndex !== null ||
                              regeneratingIndex !== null ||
                              record.queueStatus === "completed"
                            }
                          >
                            {record.approved
                              ? "Undo Approval"
                              : "✓ Approve"}
                          </button>

                          {/* INDIVIDUAL SEND BUTTON */}

                          <button
                            className="send-btn"
                            onClick={() => sendMessage(index)}
                            disabled={
                              sendingIndex !== null ||
                              record.queueStatus === "completed"
                            }
                          >
                            {sendingIndex === index
                              ? "Sending..."
                              : record.queueStatus === "completed"
                              ? "✓ Completed"
                              : record.queueStatus === "failed"
                              ? "↻ Retry Send"
                              : "Send Message →"}
                          </button>

                        </div>
                      </>
                    )}

                    {/* MESSAGE STATUS */}

                    {record.queueStatus !== "not_queued" && (
                      <div className={`queue-status ${record.queueStatus}`}>
                        {record.queueStatus === "processing" &&
                          "◌ Processing Message..."}

                        {record.queueStatus === "completed" &&
                          "✓ Automation Completed"}

                        {record.queueStatus === "failed" &&
                          "✕ Sending Failed"}
                      </div>
                    )}

                    {record.sendError && (
                      <p className="error-message">
                        {record.sendError}
                      </p>
                    )}

                  </div>
                ))}
              </div>

              {generatedData.failed_records?.length > 0 && (
                <div className="invalid-list">
                  <h3>Generation Failed</h3>

                  {generatedData.failed_records.map((item, index) => (
                    <p key={index}>
                      Row {item.row}: {item.error}
                    </p>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="empty-state">
              <div className="empty-icon">✉</div>
              <h3>No messages generated yet</h3>
              <p>
                Enter your instruction and generate messages.
              </p>
            </div>
          )}

          {/* SENDING SUMMARY */}

          {generatedData && (
            <div className="send-area">
              <div>
                <h3>Individual Message Sending</h3>

                <p>
                  {readyCount} messages approved with confirmed consent.
                </p>

                <p>
                  {completedCount} automation processes completed.
                </p>
              </div>
            </div>
          )}

        </section>
      </main>

      <footer>
        <div className="footer-logo">
          MsgMate <span>AI</span>
        </div>

        <p>
          Made with <span className="heart">♥</span> by Digvijay Rout
        </p>

        <span className="copyright">
          © 2026 MsgMate AI
        </span>
      </footer>

    </div>
  );
}

export default App;