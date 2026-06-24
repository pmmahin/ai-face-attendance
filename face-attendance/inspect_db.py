import sqlite3
import json

DB_FILE = 'database.db'

def inspect():
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    
    print("\n" + "="*70)
    print("  AI ATTENDANCE SYSTEM - LOCAL DATABASE INSPECTOR")
    print("="*70)
    
    # 1. Enrolled Students
    print("\n[Table: students]")
    cursor.execute("SELECT id, name, descriptor FROM students")
    students = cursor.fetchall()
    
    if not students:
        print("   (No students registered yet. Enroll a student in the web interface)")
    else:
        print(f"   {'Roll/ID':<15} | {'Full Name':<20} | {'Biometric Vector Snippet (128-D)'}")
        print("   " + "-"*65)
        for row in students:
            try:
                desc = json.loads(row[2])
                desc_snippet = str(desc[:3])[:-1] + ", ...]" # Show first 3 float coordinates
            except:
                desc_snippet = "[Parsing Error]"
            print(f"   {row[0]:<15} | {row[1]:<20} | {desc_snippet}")
            
    # 2. Attendance Records
    print("\n[Table: attendance]")
    cursor.execute("SELECT student_id, student_name, timestamp, match_score, status FROM attendance")
    logs = cursor.fetchall()
    
    if not logs:
        print("   (No logs captured yet. Toggle Attendance Mode to scan faces)")
    else:
        print(f"   {'Roll/ID':<15} | {'Student Name':<18} | {'Time (UTC)':<12} | {'AI Score':<8} | {'Status'}")
        print("   " + "-"*65)
        for row in logs:
            try:
                # Extract HH:MM:SS from ISO string
                time_str = row[2].split("T")[1][:8]
            except:
                time_str = row[2]
            score_pct = f"{row[3]*100:.0f}%"
            print(f"   {row[0]:<15} | {row[1]:<18} | {time_str:<12} | {score_pct:<8} | {row[4]}")
            
    print("\n" + "="*70 + "\n")
    conn.close()

if __name__ == '__main__':
    inspect()
