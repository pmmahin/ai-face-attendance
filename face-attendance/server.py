import http.server
import socketserver
import json
import sqlite3
import os
from datetime import datetime

PORT = 3000
DB_FILE = 'database.db'

# Initialize SQLite Database
def init_db():
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    # Create students table (descriptor stored as JSON string representation of Float32Array)
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS students (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            descriptor TEXT NOT NULL
        )
    ''')
    # Create attendance table
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS attendance (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id TEXT NOT NULL,
            student_name TEXT NOT NULL,
            timestamp TEXT NOT NULL,
            match_score REAL NOT NULL,
            status TEXT NOT NULL
        )
    ''')
    conn.commit()
    conn.close()

init_db()

class AttendanceAPIHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # Enable CORS for standard browser calls
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        super().end_headers()

    def do_OPTIONS(self):
        # Handle pre-flight checks
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        if self.path == '/api/students':
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            
            conn = sqlite3.connect(DB_FILE)
            cursor = conn.cursor()
            cursor.execute('SELECT id, name, descriptor FROM students')
            rows = cursor.fetchall()
            conn.close()
            
            students = []
            for row in rows:
                students.append({
                    'id': row[0],
                    'name': row[1],
                    'descriptor': json.loads(row[2])
                })
            
            self.wfile.write(json.dumps(students).encode('utf-8'))
            
        elif self.path == '/api/attendance':
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            
            conn = sqlite3.connect(DB_FILE)
            cursor = conn.cursor()
            cursor.execute('SELECT student_id, student_name, timestamp, match_score, status FROM attendance')
            rows = cursor.fetchall()
            conn.close()
            
            logs = []
            for row in rows:
                logs.append({
                    'id': row[0],
                    'name': row[1],
                    'timestamp': row[2],
                    'score': row[3],
                    'status': row[4]
                })
            
            self.wfile.write(json.dumps(logs).encode('utf-8'))
        else:
            # Fall back to serving static files (index.html, style.css, app.js, models/)
            super().do_GET()

    def do_POST(self):
        content_length = int(self.headers['Content-Length'])
        post_data = self.rfile.read(content_length)
        data = json.loads(post_data.decode('utf-8'))
        
        if self.path == '/api/students':
            student_id = data.get('id')
            name = data.get('name')
            descriptor = json.dumps(data.get('descriptor'))
            
            conn = sqlite3.connect(DB_FILE)
            cursor = conn.cursor()
            try:
                # Add or update student
                cursor.execute('INSERT OR REPLACE INTO students (id, name, descriptor) VALUES (?, ?, ?)', 
                               (student_id, name, descriptor))
                conn.commit()
                response = {'status': 'success', 'message': 'Student registered successfully'}
                self.send_response(200)
            except Exception as e:
                response = {'status': 'error', 'message': str(e)}
                self.send_response(500)
            conn.close()
            
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(response).encode('utf-8'))
            
        elif self.path == '/api/attendance':
            student_id = data.get('id')
            student_name = data.get('name')
            timestamp = data.get('timestamp')
            match_score = data.get('score')
            status = data.get('status')
            
            conn = sqlite3.connect(DB_FILE)
            cursor = conn.cursor()
            try:
                cursor.execute('INSERT INTO attendance (student_id, student_name, timestamp, match_score, status) VALUES (?, ?, ?, ?, ?)',
                               (student_id, student_name, timestamp, match_score, status))
                conn.commit()
                response = {'status': 'success', 'message': 'Attendance marked successfully'}
                self.send_response(200)
            except Exception as e:
                response = {'status': 'error', 'message': str(e)}
                self.send_response(500)
            conn.close()
            
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(response).encode('utf-8'))
            
        elif self.path == '/api/reset':
            conn = sqlite3.connect(DB_FILE)
            cursor = conn.cursor()
            try:
                cursor.execute('DELETE FROM students')
                cursor.execute('DELETE FROM attendance')
                conn.commit()
                response = {'status': 'success', 'message': 'Database reset successfully'}
                self.send_response(200)
            except Exception as e:
                response = {'status': 'error', 'message': str(e)}
                self.send_response(500)
            conn.close()
            
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(response).encode('utf-8'))
        else:
            self.send_response(404)
            self.end_headers()

# Allow restarting server without port address block
socketserver.TCPServer.allow_reuse_address = True

with socketserver.TCPServer(("", PORT), AttendanceAPIHandler) as httpd:
    print(f"AI Attendance Database Server running at http://localhost:{PORT}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
