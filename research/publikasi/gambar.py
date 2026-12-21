"""Generate the two journal figures from the project data at print resolution."""
from pathlib import Path
from importlib import import_module
import sys

import matplotlib as mpl
mpl.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
DATA = HERE.parent / "results"


def map_figure():
    module = import_module("13_peta_longsor")
    labels = module.TEKS["en"]
    labels.update(judul="Geographical coverage of the three samples",
                  sub="Points mark inventory locations in A and B. Symbol area in C scales with the number of episodes.",
                  catatan="Sources: PVMBG and MAGMA reports, archived news headlines and 2025 Ministry of Home Affairs boundaries.")
    labels["panel"] = {
        "pengembangan": "A    Model development, 2017–2021     ({n} records)",
        "uji": "B    Historical evaluation, 2022–2025     ({n} records)",
        "berita": "C    Forecast replay, October–November 2026     ({n} episodes in {m} reporting units)",
    }
    points = module.titik_kejadian()
    if [int(points[name].n.sum()) for name in module.PANEL] != [1345, 294, 109]:
        raise ValueError("Recheck the sample labels before preparing the manuscript")
    fig = module.peta(points, module.garis_provinsi(), "en", "terang")
    fig.savefig(HERE / "figure-1.png", dpi=360)
    plt.close(fig)


def contrast_figure():
    hist = pd.read_csv(DATA / "rq_l23_ringkasan.csv")
    main = pd.read_csv(DATA / "rq_l4_ringkasan.csv")
    extra = pd.read_csv(DATA / "rq_l4_pembanding.csv")

    def one(frame, **keys):
        for key, value in keys.items():
            frame = frame[frame[key] == value]
        if len(frame) != 1:
            raise ValueError(keys)
        return frame.iloc[0]

    def historical(other):
        return one(hist, bagian="selisih", sumber="ifs", kontrol="sebulan",
                   skor="skor_sigap", pembanding=other, analisis="utama")

    def comparison(other):
        return one(extra, bagian="pembanding_selisih", analisis="klaster_tanggal",
                   skor="skor_pemicu", pembanding=other)

    rows = [(5, "Daily rainfall", historical("p0")),
            (4, "Weighted three-day rain", historical("ar3")),
            (2, "Daily rainfall", one(main, bagian="selisih", analisis="utama",
                                      skor="skor_pemicu", pembanding="hujan_1hari")),
            (1, "Weighted three-day rain*", comparison("ar3_bilews")),
            (0, "Three-day total*", comparison("hujan_3hari"))]
    fig, ax = plt.subplots(figsize=(6.22, 2.68))
    fig.subplots_adjust(left=0.32, right=0.69, top=.96, bottom=.23)
    ax.set(xlim=(-.065, .13), ylim=(-.53, 6.6))
    for spine in ax.spines.values():
        spine.set_visible(False)
    ax.vlines(0, -.33, 5.4, color="#454545", linewidth=.9, linestyles="dashed")
    for tick in (-.05, .05, .1):
        ax.vlines(tick, -.33, 5.4, color="#dddddd", linewidth=.6)
    ax.set(yticks=[], xticks=[-.05, 0, .05, .1], xticklabels=["−0.05", "0", "+0.05", "+0.10"])
    ax.tick_params(labelsize=8, length=0)
    ax.set_xlabel("Difference in matched AUC", size=8.4)
    trans = ax.get_yaxis_transform()
    for y, heading in [(6.12, "A   Historical records (294 cases)"), (3.07, "B   Forecast replay (101 episodes)")]:
        ax.text(-.83, y, heading, transform=trans, size=8.8, weight="bold", va="center")
    ax.text(1.06, 6.12, "Difference [95% CI]", size=8.2, weight="bold", transform=trans, va="center")
    for y, name, row in rows:
        color = "#164F83" if y <= 2 else "#292929"
        ax.plot([row.bawah, row.atas], [y, y], color=color, lw=1.5, solid_capstyle="round")
        ax.scatter([row.nilai], [y], color=color, s=25, marker="o" if y > 1 else "D", zorder=3)
        ax.text(-.83, y, name, transform=trans, size=8.1, va="center")
        label = f"{row.nilai:+.3f} [{row.bawah:+.3f}, {row.atas:+.3f}]".replace("-", "−")
        ax.text(1.06, y, label, transform=trans, size=8.0, va="center")
    fig.savefig(HERE / "figure-2.png", dpi=360)
    plt.close(fig)


if __name__ == "__main__":
    with mpl.rc_context():
        map_figure()
    contrast_figure()
