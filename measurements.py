from pathlib import Path
from tempfile import TemporaryDirectory
from ctm_data import recording
import matplotlib.pyplot as plt

filename = ""  # Type a file name here, or leave empty for synthetic data.
if filename:
    run = recording(filename)
else:
    print("Synthetic recordings")
    with TemporaryDirectory() as folder:
        regular = Path(folder) / "synthetic-regular.csv"
        regular.write_text("elapsed_ms,height_cm\n0,2\n100,4\n200,5\n")
        reference = recording(regular)
        print(reference.summary())
        marked = Path(folder) / "synthetic-marked.csv"
        marked.write_text(
            "elapsed_ms,event,event_seq,height_cm,v_phase\n"
            "0,0,0,2,\n80,4,1,,1\n80,5,2,,1\n"
            "100,0,0,3,1\n260,0,0,6,1\n"
        )
        run = recording(marked)

print(run.summary())
for seq, t, code in zip(run.events.sequence, run.events.time, run.events.code):
    print(f"Marker {seq} at {t} s, code {code}")
ax = run.plot(markers=True)
if not filename:
    ax.plot(reference.time, reference["height_cm"], "o--", label="regular")
    ax.legend()
plt.show()
